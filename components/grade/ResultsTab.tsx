'use client';
/* Results: four numbers in one row; a strip of every paper's score against the pass mark and the class average; the
   papers themselves (tap one to check or fix it); and the few items most of the class missed. Colour is kept for one
   meaning: clay marks a score under the pass mark. Everything else is ink on paper. */
import { useMemo, useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';
import SelectField, { SelectOption } from './SelectField';
import { SwipeDeleteRow } from './SwipeDelete';
import { examStats, GradeExam, Paper, passPctOf, sheetKey, sheetQuestions } from '@/lib/omr/store';

type Sort = 'name' | 'high' | 'low';
/** papers a page of the results list */
const PAGE = 20;
type Show = 'all' | 'passed' | 'failed';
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
          const said = r.verdict === 'check' ? 'to check' : r.verdict === 'pass' ? 'passed' : 'failed';
          return (
            <button key={r.p.id} className="st-dot" data-pass={r.verdict === 'check' ? 'check' : r.verdict === 'pass'} style={{ left: x(r.score), bottom: `${level * 14}px` }} onClick={() => open(r.p.id)}
              aria-label={`${r.p.name || 'No name'}: ${r.score} of ${total}, ${said}`}>
              <span className="st-tip" role="presentation"><b>{r.p.name || 'No name'}</b>{r.score} of {total} · {said}</span>
            </button>
          );
        })}
      </div>
      <div className="st-axis" aria-hidden>{ticks.map(t => <span key={t} style={{ left: x(t) }}>{t}</span>)}</div>
    </div>
  );
}

export default function ResultsTab({ e, set, papers, open, onDelete }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void; papers: Paper[]; open: (id: string) => void; onDelete?: (p: Paper) => void }) {
  const [sort, setSort] = useState<Sort>('name');
  const [show, setShow] = useState<Show>('all');
  const [allItems, setAllItems] = useState(false);
  const [page, setPage] = useState(0);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const st = useMemo(() => examStats(e, papers), [e, papers]);
  const sortOptions = useMemo<SelectOption<Sort>[]>(() => (
    st.total > 0
      ? [{ value: 'name', label: 'A to Z' }, { value: 'high', label: 'Highest first' }, { value: 'low', label: 'Lowest first' }]
      : [{ value: 'name', label: 'A to Z' }]
  ), [st.total]);
  const pct = passPctOf(e);
  const setPct = (v: number) => set(x => ({ ...x, passPct: Math.max(5, Math.min(100, Math.round(v))), updated: Date.now() }));
  const byName = (a: { p: Paper }, b: { p: Paper }) => (a.p.name || '~').localeCompare(b.p.name || '~');
  const rows = useMemo(() => [...st.scored].sort((a, b) => sort === 'high' ? b.score - a.score || byName(a, b) : sort === 'low' ? a.score - b.score || byName(a, b) : byName(a, b)), [st.scored, sort]);
  const shown = show === 'all' || !st.total ? rows : rows.filter(r => r.verdict === (show === 'passed' ? 'pass' : 'fail'));
  // a page of PAGE papers at a time; a filter or a sort starts again from the first, and a page past the end (papers
  // removed) falls back to the last
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1);
  const onPage = shown.slice(at * PAGE, (at + 1) * PAGE);
  const turn = (i: number) => { setPage(i); document.querySelector('.r-list')?.scrollIntoView({ block: 'nearest' }); };
  const missed = st.items.filter(it => it.k.length && it.seen && it.pct < 0.5).sort((a, b) => a.pct - b.pct);

  const csv = () => {
    const key = sheetKey(e); const qs = sheetQuestions(e);
    const head = ['Name', 'Score', 'Out of', 'Percent', 'Result', ...qs.map((_, i) => `Q${i + 1}`)];
    const lines = rows.map(r => [r.p.name, r.score, r.total, r.total ? (100 * r.score / r.total).toFixed(1) : '', r.total ? (r.verdict === 'pass' ? 'Passed' : r.verdict === 'fail' ? 'Failed' : 'Check') : '', ...r.p.answers.map(a => (r.p.overrides[a.q] ?? a.marked).join('/'))]);
    const body = [head, ['Key', '', '', '', `Pass mark ${st.mark} (${pct}%)`, ...qs.map((_, i) => (key[i + 1] || []).join('/'))], ...lines].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'results'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!papers.length) return (
    <div className="g-panel g-empty">
      <Ico n="chart" s={30} />
      <p>Scores show here once papers are scanned.</p>
    </div>
  );
  const avgPct = st.total ? Math.round((100 * st.avg) / st.total) : 0;
  return (
    <div className="g-panel r-wrap">
      <dl className="r-stats">
        <div><dt>Papers</dt><dd>{papers.length}</dd></div>
        <div><dt>Passed</dt><dd>{st.total ? st.passed : '–'}{st.total > 0 && <small> of {papers.length}</small>}</dd>{st.total > 0 && <span className="r-sub">{st.failed} failed{st.open ? ` · ${st.open} to check` : ''}</span>}</div>
        <div><dt>Highest</dt><dd>{st.total ? st.highest : '–'}{st.total > 0 && <small> of {st.total}</small>}</dd>{st.total > 0 && <span className="r-sub">Lowest {st.lowest}</span>}</div>
        <div><dt>Average</dt><dd>{st.total ? st.avg.toFixed(1) : '–'}{st.total > 0 && <small> · {avgPct}%</small>}</dd>{st.total > 0 && <span className="r-sub">Pass mark {st.mark}</span>}</div>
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
            {st.total > 0 && (
              <div className="seg" role="group" aria-label="Show">
                <button aria-pressed={show === 'all'} onClick={() => { setShow('all'); setPage(0); }}>All <span className="r-n">{rows.length}</span></button>
                <button aria-pressed={show === 'passed'} onClick={() => { setShow('passed'); setPage(0); }}>Passed <span className="r-n">{st.passed}</span></button>
                <button aria-pressed={show === 'failed'} onClick={() => { setShow('failed'); setPage(0); }}>Failed <span className="r-n">{st.failed}</span></button>
              </div>
            )}
            <div className="r-bar-end">
              <SelectField className="r-sort" label="Order" value={sort} options={sortOptions} onChange={v => { setSort(v); setPage(0); }} />
              <button className="btn sm" onClick={csv}><Ico n="download" s={17} />CSV</button>
            </div>
          </div>
          <div className="r-list" role="list">
            {!shown.length && <p className="r-none">{show === 'passed' ? 'Nobody passed yet.' : 'Nobody failed.'}</p>}
            {onPage.map(r => {
              const pass = r.verdict === 'pass';
              const row = (
                <button key={r.p.id} className="r-row" role={onDelete ? undefined : 'listitem'} onClick={() => open(r.p.id)}>
                  <span className="r-name">{r.p.name || <span className="faint">No name</span>}</span>
                  <span className="r-score"><b>{r.score}</b><span className="faint"> / {r.total}</span></span>
                  {r.total > 0 ? (
                    <span className="r-meter" data-pass={r.verdict === 'check' ? 'check' : pass} aria-label={r.verdict === 'check' ? 'To check' : pass ? 'Passed' : 'Failed'}>
                      <i style={{ width: `${(100 * r.score) / r.total}%` }} /><s style={{ left: `${(100 * st.mark) / r.total}%` }} />
                    </span>
                  ) : <span />}
                  <span className="r-res">{r.flags ? <span className="r-due"><Ico n="warn" s={15} />{r.flags} to check</span> : r.total ? (pass ? 'Passed' : 'Failed') : ''}</span>
                  <Ico n="chevron" s={16} className="r-go" />
                </button>
              );
              return onDelete ? (
                <SwipeDeleteRow key={r.p.id} id={r.p.id} role="listitem" bg="var(--surface-page)" openId={swipedId} onOpenChange={setSwipedId} onDelete={() => onDelete(r.p)}>
                  {row}
                </SwipeDeleteRow>
              ) : row;
            })}
          </div>
          {pages > 1 && (
            <nav className="r-pages" aria-label="Pages of papers">
              <span className="r-range">{at * PAGE + 1}–{Math.min(shown.length, (at + 1) * PAGE)} of {shown.length}</span>
              <span className="r-pg">
                <button className="r-pgb" disabled={at === 0} onClick={() => turn(at - 1)} aria-label="Previous page"><Ico n="chevron" s={16} className="r-prev" /></button>
                {Array.from({ length: pages }, (_, i) => i).filter(i => pages <= 7 || i === 0 || i === pages - 1 || Math.abs(i - at) <= 1).map((i, j, list) => (
                  <span key={i} className="r-pgw">{j > 0 && i - list[j - 1] > 1 && <span className="r-gap" aria-hidden>…</span>}
                    <button className="r-pgb" aria-current={i === at ? 'page' : undefined} onClick={() => turn(i)}>{i + 1}</button></span>
                ))}
                <button className="r-pgb" disabled={at === pages - 1} onClick={() => turn(at + 1)} aria-label="Next page"><Ico n="chevron" s={16} /></button>
              </span>
            </nav>
          )}
        </section>

        {st.total > 0 && (
          <section className="r-block r-missed">
            <div className="r-bar"><h3>Most missed</h3></div>
            {missed.length ? (
              <ol className="r-miss">
                {missed.slice(0, 5).map(it => (
                  <li key={it.n} data-tip={it.q.text || undefined}>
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

      <Panel open={allItems} onClose={() => setAllItems(false)} title="Every item" description="Share of the class that got it right." width={520}>
        <div className="r-items">
          {st.items.map(it => (
            <div key={it.n} className="r-item" data-tip={it.q.text || undefined}>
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
