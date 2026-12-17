'use client';
/* Results: four numbers in one row; a strip of every paper's score against the pass mark and the class average; the
   papers themselves (tap one to check or fix it); and the few items most of the class missed. Colour is kept for one
   meaning: clay marks a score under the pass mark. Everything else is ink on paper. */
import { useMemo, useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';
import { examStats, GradeExam, Paper, passPctOf, sheetKey, sheetQuestions } from '@/lib/omr/store';

type Sort = 'name' | 'score';
type Row = ReturnType<typeof examStats>['scored'][number];

/** every paper as a dot on 0 to the item count, stacked where scores repeat, with the pass mark and the average */
function ScoreStrip({ rows, total, mark, avg, open }: { rows: Row[]; total: number; mark: number; avg: number; open: (id: string) => void }) {
  const dots = useMemo(() => {
    const seen: Record<number, number> = {};
    return [...rows].sort((a, b) => a.score - b.score).map(r => ({ r, level: (seen[r.score] = (seen[r.score] ?? -1) + 1) }));
  }, [rows]);
  const high = Math.max(0, ...dots.map(d => d.level));
  const x = (v: number) => `${(100 * v) / Math.max(1, total)}%`;
  const ticks = [0, Math.round(total / 4), Math.round(total / 2), Math.round((3 * total) / 4), total];
  return (
    <div className="st" style={{ '--rows': high + 1 } as React.CSSProperties}>
      <div className="st-plot">
        {ticks.map(t => <i key={t} className="st-grid" style={{ left: x(t) }} />)}
        <div className="st-ref st-pass" data-flip={mark > total * 0.72} style={{ left: x(mark) }}><span>Pass {mark}</span></div>
        <div className="st-ref st-avg" data-flip={avg > total * 0.72} style={{ left: x(avg) }}><span>Average {avg.toFixed(1)}</span></div>
        {dots.map(({ r, level }) => {
          const pass = r.score >= mark;
          return (
            <button key={r.p.id} className="st-dot" data-pass={pass} style={{ left: x(r.score), bottom: `${level * 14}px` }} onClick={() => open(r.p.id)}
              aria-label={`${r.p.name || 'No name'}: ${r.score} of ${total}, ${pass ? 'passed' : 'failed'}`}>
              <span className="st-tip" role="presentation"><b>{r.p.name || 'No name'}</b>{r.score} of {total} · {pass ? 'passed' : 'failed'}</span>
            </button>
          );
        })}
      </div>
      <div className="st-axis" aria-hidden>{ticks.map(t => <span key={t} style={{ left: x(t) }}>{t}</span>)}</div>
    </div>
  );
}

export default function ResultsTab({ e, set, papers, open }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void; papers: Paper[]; open: (id: string) => void }) {
  const [sort, setSort] = useState<Sort>('name');
  const [roster, setRoster] = useState(false);
  const [allItems, setAllItems] = useState(false);
  const st = useMemo(() => examStats(e, papers), [e, papers]);
  const pct = passPctOf(e);
  const setPct = (v: number) => set(x => ({ ...x, passPct: Math.max(5, Math.min(100, Math.round(v))), updated: Date.now() }));
  const rows = useMemo(() => [...st.scored].sort((a, b) => sort === 'score' ? b.score - a.score : (a.p.name || '~').localeCompare(b.p.name || '~')), [st.scored, sort]);
  const missed = st.items.filter(it => it.k.length && it.seen && it.pct < 0.5).sort((a, b) => a.pct - b.pct);

  const csv = () => {
    const key = sheetKey(e); const qs = sheetQuestions(e);
    const head = ['Name', 'Score', 'Out of', 'Percent', 'Result', ...qs.map((_, i) => `Q${i + 1}`)];
    const lines = rows.map(r => [r.p.name, r.score, r.total, r.total ? (100 * r.score / r.total).toFixed(1) : '', r.total ? (r.score >= st.mark ? 'Passed' : 'Failed') : '', ...r.p.answers.map(a => (r.p.overrides[a.q] ?? a.marked).join('/'))]);
    const body = [head, ['Key', '', '', '', `Pass mark ${st.mark} (${pct}%)`, ...qs.map((_, i) => (key[i + 1] || []).join('/'))], ...lines].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'results'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!papers.length) return (
    <div className="g-panel g-empty">
      <Ico n="chart" s={30} />
      <p>Scores show here once papers are scanned.</p>
    </div>
  );
  const toCheck = papers.length - st.checked;
  const avgPct = st.total ? Math.round((100 * st.avg) / st.total) : 0;
  return (
    <div className="g-panel r-wrap">
      <dl className="r-stats">
        <div><dt>Papers</dt><dd>{papers.length}</dd></div>
        <div><dt>Checked</dt><dd>{st.checked}<small> of {papers.length}</small></dd>{toCheck > 0 && <span className="r-sub r-due"><Ico n="warn" s={15} />{toCheck} to check</span>}</div>
        <div><dt>Highest</dt><dd>{st.total ? st.highest : '–'}{st.total > 0 && <small> of {st.total}</small>}</dd>{st.total > 0 && <span className="r-sub">Lowest {st.lowest}</span>}</div>
        <div><dt>Average</dt><dd>{st.total ? st.avg.toFixed(1) : '–'}{st.total > 0 && <small> · {avgPct}%</small>}</dd>{st.total > 0 && <span className="r-sub">{st.passed} passed · {st.failed} failed</span>}</div>
      </dl>

      {st.total > 0 && (
        <section className="r-block">
          <div className="r-bar">
            <h3>Scores</h3>
            <div className="r-passctl" role="group" aria-label="Pass mark">
              <span>Pass at <b>{st.mark}</b> of {st.total}</span>
              <span className="r-step">
                <button onClick={() => setPct(pct - 5)} aria-label="Lower the pass mark"><Ico n="minus" s={16} /></button>
                <span>{pct}%</span>
                <button onClick={() => setPct(pct + 5)} aria-label="Raise the pass mark"><Ico n="plus" s={16} /></button>
              </span>
            </div>
          </div>
          <ScoreStrip rows={st.scored} total={st.total} mark={st.mark} avg={st.avg} open={open} />
        </section>
      )}

      <div className="r-grid">
        <section className="r-block">
          <div className="r-bar">
            <h3>Papers</h3>
            <div className="seg" aria-label="Sort">
              <button aria-pressed={sort === 'name'} onClick={() => setSort('name')}>A–Z</button>
              <button aria-pressed={sort === 'score'} onClick={() => setSort('score')}>Score</button>
            </div>
            <div className="r-bar-end">
              <button className="btn ghost sm" onClick={() => setRoster(true)}><Ico n="users" s={17} />Class list</button>
              <button className="btn sm" onClick={csv}><Ico n="download" s={17} />CSV</button>
            </div>
          </div>
          <div className="r-list" role="list">
            {rows.map(r => {
              const pass = r.total > 0 && r.score >= st.mark;
              return (
                <button key={r.p.id} className="r-row" role="listitem" onClick={() => open(r.p.id)}>
                  <span className="r-name">{r.p.name || <span className="faint">No name</span>}</span>
                  <span className="r-score"><b>{r.score}</b><span className="faint"> / {r.total}</span></span>
                  {r.total > 0 ? (
                    <span className="r-meter" data-pass={pass} aria-label={pass ? 'Passed' : 'Failed'}>
                      <i style={{ width: `${(100 * r.score) / r.total}%` }} /><s style={{ left: `${(100 * st.mark) / r.total}%` }} />
                    </span>
                  ) : <span />}
                  <span className="r-res">{r.flags ? <span className="r-due"><Ico n="warn" s={15} />{r.flags} to check</span> : r.total ? (pass ? 'Passed' : 'Failed') : ''}</span>
                  <Ico n="chevron" s={16} className="r-go" />
                </button>
              );
            })}
          </div>
        </section>

        {st.total > 0 && (
          <section className="r-block r-missed">
            <div className="r-bar"><h3>Most missed</h3></div>
            {missed.length ? (
              <ol className="r-miss">
                {missed.slice(0, 5).map(it => (
                  <li key={it.n} title={it.q.text}>
                    <b className="r-qn">{it.n}</b>
                    <span className="r-qt">{it.q.text || `Item ${it.n}`}</span>
                    <span className="r-qs">{Math.round(it.pct * 100)}%{it.common && <> · chose {it.common.l}</>}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="r-none">Most of the class got every item.</p>}
            <button className="link r-more" onClick={() => setAllItems(true)}>All {st.items.length} items</button>
          </section>
        )}
      </div>

      <Panel open={roster} onClose={() => setRoster(false)} title="Class list" description="One name a line.">
        <textarea className="input" rows={14} style={{ height: 'auto', padding: 12, lineHeight: 1.55 }} value={e.roster} placeholder={'Dela Cruz, Juan\nSantos, Maria'} onChange={ev => set(x => ({ ...x, roster: ev.target.value }))} />
      </Panel>
      <Panel open={allItems} onClose={() => setAllItems(false)} title="Every item" description="Share of the class that got it right." width={520}>
        <div className="r-items">
          {st.items.map(it => (
            <div key={it.n} className="r-item" title={it.q.text}>
              <b>{it.n}</b>
              <span className="r-meter" data-pass={!(it.k.length > 0 && it.pct < 0.5)}><i style={{ width: `${Math.round(it.pct * 100)}%` }} /></span>
              <span>{it.k.length ? `${Math.round(it.pct * 100)}%` : '–'}</span>
              <span className="faint">{it.common ? `chose ${it.common.l}` : ''}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
