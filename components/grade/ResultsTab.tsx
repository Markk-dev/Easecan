'use client';
/* Results: four numbers (papers, checked, highest, average with how many passed), the passing score and how it is
   worked out, every paper (tap one to check or fix it), and, beside them, the questions most of the class missed and how
   the scores spread. The class list and the full item list open in drawers. */
import { useMemo, useState } from 'react';
import { ArrowDown, CaretRight, Check, DownloadSimple, ListNumbers, UsersThree, Warning } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import Panel from './Panel';
import { examStats, GradeExam, Paper, passPctOf, sheetKey, sheetQuestions } from '@/lib/omr/store';

type Sort = 'name' | 'score';

export default function ResultsTab({ e, set, papers, open }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void; papers: Paper[]; open: (id: string) => void }) {
  const [sort, setSort] = useState<Sort>('name');
  const [roster, setRoster] = useState(false);
  const [allItems, setAllItems] = useState(false);
  const st = useMemo(() => examStats(e, papers), [e, papers]);
  const pct = passPctOf(e);
  const setPct = (v: number) => set(x => ({ ...x, passPct: Math.max(1, Math.min(100, Math.round(v))), updated: Date.now() }));
  const rows = useMemo(() => [...st.scored].sort((a, b) => sort === 'score' ? b.score - a.score : (a.p.name || '~').localeCompare(b.p.name || '~')), [st.scored, sort]);
  const missed = st.items.filter(it => it.k.length && it.seen && it.pct < 0.5).sort((a, b) => a.pct - b.pct);
  const bins = useMemo(() => {
    const b = Array(10).fill(0) as number[];
    st.scored.forEach(r => { if (r.total) b[Math.min(9, Math.floor((r.score / r.total) * 10))]++; });
    return b;
  }, [st.scored]);
  const most = Math.max(1, ...bins);

  const csv = () => {
    const key = sheetKey(e); const qs = sheetQuestions(e);
    const head = ['Name', 'Score', 'Out of', 'Percent', 'Result', ...qs.map((_, i) => `Q${i + 1}`)];
    const lines = rows.map(r => [r.p.name, r.score, r.total, r.total ? (100 * r.score / r.total).toFixed(1) : '', r.total ? (r.score >= st.mark ? 'Passed' : 'Failed') : '', ...r.p.answers.map(a => (r.p.overrides[a.q] ?? a.marked).join('/'))]);
    const body = [head, ['Key', '', '', '', `Pass mark ${st.mark} (${pct}%)`, ...qs.map((_, i) => (key[i + 1] || []).join('/'))], ...lines].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'results'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!papers.length) return (
    <div className="g-panel g-empty card">
      <Icon i={ListNumbers} s={28} />
      <p>No papers yet. Scan some in Scan, and their scores show here.</p>
    </div>
  );
  const avgPct = st.total ? Math.round((100 * st.avg) / st.total) : 0;
  return (
    <div className="g-panel">
      <div className="r-stats">
        <div className="r-stat"><span className="r-k">Papers</span><b>{papers.length}</b><span className="r-sub">scanned</span></div>
        <div className="r-stat"><span className="r-k">Checked</span><b>{st.checked}<small> / {papers.length}</small></b>
          <span className="r-sub">{papers.length - st.checked ? <><Icon i={Warning} s={12} w="fill" className="ic-check" />{papers.length - st.checked} still to check</> : 'nothing left to check'}</span></div>
        <div className="r-stat"><span className="r-k">Highest</span><b>{st.total ? st.highest : '–'}<small>{st.total ? ` / ${st.total}` : ''}</small></b><span className="r-sub">{st.total ? `lowest ${st.lowest}` : 'set the key to score'}</span></div>
        <div className="r-stat"><span className="r-k">Average</span><b>{st.total ? st.avg.toFixed(1) : '–'}<small>{st.total ? ` · ${avgPct}%` : ''}</small></b>
          {st.total > 0 && <>
            <div className="r-split" aria-hidden><i style={{ flex: st.passed }} /><s style={{ flex: st.failed }} /></div>
            <span className="r-sub"><b className="pv-pass">{st.passed} passed</b> · <b className="pv-fail">{st.failed} failed</b></span>
          </>}
        </div>
      </div>

      {st.total > 0 && (
        <div className="r-rule">
          <span>Passing score</span>
          <span className="stepper"><button onClick={() => setPct(pct - 5)} aria-label="Lower the passing percent">−</button><span>{pct}%</span><button onClick={() => setPct(pct + 5)} aria-label="Raise the passing percent">+</button></span>
          <span className="faint">{pct}% of {st.total} items = {((pct / 100) * st.total).toFixed(2).replace(/\.?0+$/, '')}, rounded up: pass at <b>{st.mark}</b> or more</span>
        </div>
      )}

      <div className="r-grid">
        <section>
          <div className="r-bar">
            <h3>Papers</h3>
            <div className="seg" aria-label="Sort">
              <button aria-pressed={sort === 'name'} onClick={() => setSort('name')}>A–Z</button>
              <button aria-pressed={sort === 'score'} onClick={() => setSort('score')}><Icon i={ArrowDown} s={12} />Score</button>
            </div>
            <div className="row" style={{ marginLeft: 'auto' }}>
              <button className="btn sm ghost" onClick={() => setRoster(true)}><Icon i={UsersThree} s={14} />Class list</button>
              <button className="btn sm" onClick={csv}><Icon i={DownloadSimple} s={14} />CSV</button>
            </div>
          </div>
          <div className="r-list card" role="list">
            <div className="r-row r-head" aria-hidden><span>Student</span><span>Score</span><span>Result</span><span>Review</span></div>
            {rows.map(r => {
              const pass = r.total > 0 && r.score >= st.mark;
              return (
                <button key={r.p.id} className="r-row" role="listitem" onClick={() => open(r.p.id)}>
                  <span className="r-name">{r.p.name || <span className="faint">No name</span>}</span>
                  <span className="r-score"><b>{r.score}</b><span className="faint"> / {r.total}</span><span className="r-pct">{r.total ? `${Math.round(100 * r.score / r.total)}%` : ''}</span></span>
                  <span className="r-res">{r.total ? <><i data-pass={pass} />{pass ? 'Passed' : 'Failed'}</> : <span className="faint">–</span>}</span>
                  <span className="r-chk">{r.flags ? <><Icon i={Warning} s={13} w="fill" className="ic-check" />{r.flags} to check</> : <><Icon i={Check} s={13} className="ic-right" />Checked</>}</span>
                  <Icon i={CaretRight} s={14} className="r-go" />
                </button>
              );
            })}
          </div>
        </section>

        {st.total > 0 && (
          <aside className="r-side">
            <div className="card r-card">
              <h3>Questions to revisit</h3>
              <p className="faint r-note">Fewer than half of the class got these right: worth going over, or checking the key.</p>
              {missed.length ? (
                <ol className="r-miss">
                  {missed.slice(0, 6).map(it => (
                    <li key={it.n}>
                      <b className="r-qn">{it.n}</b>
                      <span className="r-qt">{it.q.text || `Question ${it.n}`}</span>
                      <span className="r-qs"><b>{Math.round(it.pct * 100)}%</b> right{it.common ? <> · most chose <b>{it.common.l}</b></> : ''}{it.blank ? ` · ${it.blank} blank` : ''}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="r-ok"><Icon i={Check} s={15} w="bold" />Every question was answered right by at least half of the class.</p>}
              <button className="btn ghost sm" onClick={() => setAllItems(true)}><Icon i={ListNumbers} s={14} />All {st.items.length} items</button>
            </div>
            <div className="card r-card">
              <h3>Score spread</h3>
              <div className="r-hist" role="img" aria-label="How many papers scored in each tenth of the items">
                {bins.map((c, i) => <div key={i} className="r-col" data-pass={i * 10 + 5 >= pct}><i style={{ height: `${(c / most) * 100}%` }} /><span>{c || ''}</span></div>)}
              </div>
              <div className="r-axis"><span>0%</span><span>50%</span><span>100%</span></div>
            </div>
          </aside>
        )}
      </div>

      <Panel open={roster} onClose={() => setRoster(false)} title="Class list" description="One student a line. Names show as choices when you name a scanned paper.">
        <textarea className="input" rows={12} style={{ height: 'auto', padding: 10, lineHeight: 1.5 }} value={e.roster} placeholder={'Dela Cruz, Juan\nSantos, Maria'} onChange={ev => set(x => ({ ...x, roster: ev.target.value }))} />
      </Panel>
      <Panel open={allItems} onClose={() => setAllItems(false)} title="Every item" description="The share of the class that got each one right, with the most common wrong answer." width={520}>
        <div className="r-items">
          {st.items.map(it => (
            <div key={it.n} className="r-item" title={it.q.text}>
              <b>{it.n}</b>
              <div className="bar" data-low={it.k.length > 0 && it.pct < 0.5}><i style={{ width: `${Math.round(it.pct * 100)}%` }} /></div>
              <span>{it.k.length ? `${Math.round(it.pct * 100)}%` : '–'}</span>
              <span className="faint">{it.common ? `most wrong: ${it.common.l}` : ''}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
