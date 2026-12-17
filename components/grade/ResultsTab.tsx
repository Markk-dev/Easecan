'use client';
/* Results: class summary, every paper (click to check or fix), and item analysis to spot questions that misled the class. */
import { useMemo, useState } from 'react';
import { DownloadSimple, UsersThree } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { FLAG, GradeExam, Paper, scorePaper, sheetKey, sheetQuestions } from '@/lib/omr/store';

export default function ResultsTab({ e, set, papers, open }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void; papers: Paper[]; open: (id: string) => void }) {
  const [showRoster, setShowRoster] = useState(false);
  const key = useMemo(() => sheetKey(e), [e]);
  const qs = useMemo(() => sheetQuestions(e), [e]);
  const rows = useMemo(() => papers.map(p => ({ p, ...scorePaper(e, p.answers, p.overrides) })).sort((a, b) => (a.p.name || a.p.studentId || '~').localeCompare(b.p.name || b.p.studentId || '~')), [papers, e]);
  const total = Object.keys(key).length;
  const scores = rows.map(r => r.score);
  const avg = scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : 0;
  const items = useMemo(() => qs.map((q, i) => {
    const n = i + 1; const k = key[n] || []; const counts: Record<string, number> = {}; let right = 0, seen = 0;
    papers.forEach(p => { const a = p.answers.find(x => x.q === n); if (!a || a.status === 'unreadable') return; const got = p.overrides[n] ?? a.marked; seen++; const g = got.length === 1 ? got[0] : got.length ? '×' : '–'; counts[g] = (counts[g] || 0) + 1; if (k.length && got.length === 1 && k.includes(got[0])) right++; });
    const wrong = Object.entries(counts).filter(([l]) => !k.includes(l) && l !== '–').sort((a, b) => b[1] - a[1])[0];
    return { n, k, pct: seen ? right / seen : 0, seen, wrong };
  }), [qs, key, papers]);
  const csv = () => {
    const head = ['Name', 'ID', 'Score', 'Out of', 'Percent', ...qs.map((_, i) => `Q${i + 1}`)];
    const lines = rows.map(r => [r.p.name, r.p.studentId, r.score, r.total, r.total ? (100 * r.score / r.total).toFixed(1) : '', ...r.p.answers.map(a => (r.p.overrides[a.q] ?? a.marked).join('/'))]);
    const body = [head, ['Key', '', '', '', '', ...qs.map((_, i) => (key[i + 1] || []).join('/'))], ...lines].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'results'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (!papers.length) return (
    <div className="g-panel card" style={{ textAlign: 'center', padding: 40 }}>
      <p className="muted" style={{ margin: 0 }}>No papers yet. Scan some in the Scan tab.</p>
    </div>
  );
  return (
    <div className="g-panel">
      <div className="r-stats">
        <div className="r-stat"><b>{papers.length}</b><span>paper{papers.length === 1 ? '' : 's'}</span></div>
        <div className="r-stat"><b>{total ? `${avg.toFixed(1)}` : '–'}</b><span>average of {total}</span></div>
        <div className="r-stat"><b>{total && scores.length ? Math.max(...scores) : '–'}</b><span>highest</span></div>
        <div className="r-stat"><b>{rows.filter(r => r.flags).length}</b><span>{rows.filter(r => r.flags).length === 1 ? 'paper' : 'papers'} to check</span></div>
      </div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontFamily: 'var(--font-sans)', fontSize: 15 }}>Papers</h3>
        <div className="row">
          <button className="btn sm ghost" onClick={() => setShowRoster(s => !s)} aria-expanded={showRoster}><Icon i={UsersThree} s={14} />Class list</button>
          <button className="btn sm" onClick={csv}><Icon i={DownloadSimple} s={14} />Export CSV</button>
        </div>
      </div>
      {showRoster && (
        <label className="field card g-panel" style={{ marginBottom: 10 }}>One student per line: ID, then name. Scanned IDs get their names.
          <textarea className="input" rows={5} style={{ height: 'auto', padding: 8, fontFamily: 'var(--font-mono)', fontSize: 12 }} value={e.roster} placeholder={'230101 Dela Cruz, Juan\n230102 Santos, Maria'} onChange={ev => set(x => ({ ...x, roster: ev.target.value }))} />
        </label>
      )}
      <div className="card" style={{ padding: 0, overflow: 'auto', marginBottom: 18 }}>
        <table className="r-table">
          <thead><tr><th>Student</th><th>ID</th><th>Score</th><th style={{ width: '30%' }}></th><th>Check</th></tr></thead>
          <tbody>
            {rows.map(r => {
              const pct = r.total ? r.score / r.total : 0;
              const flags = r.p.answers.filter(a => !r.p.overrides[a.q] && FLAG.includes(a.status)).length;
              return (
                <tr key={r.p.id} onClick={() => open(r.p.id)}>
                  <td>{r.p.name || <span className="faint">No name</span>}</td>
                  <td>{r.p.studentId || <span className="faint">–</span>}</td>
                  <td><b>{r.score}</b><span className="faint"> / {r.total}</span></td>
                  <td><div className="bar" data-low={pct < 0.5}><i style={{ width: `${Math.round(pct * 100)}%` }} /></div></td>
                  <td>{flags ? <span className="badge yellow">{flags}</span> : <span className="badge green">OK</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {total > 0 && <>
        <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-sans)', fontSize: 15 }}>Items <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>— share of the class that got each right; red ones may need a second look</span></h3>
        <div className="items">
          {items.map(it => (
            <div key={it.n} className="item" title={it.wrong ? `Most common wrong answer: ${it.wrong[0]} (${it.wrong[1]})` : ''}>
              <b>{it.n}</b>
              <div className="bar" data-low={it.k.length > 0 && it.pct < 0.4}><i style={{ width: `${Math.round(it.pct * 100)}%` }} /></div>
              <span className="muted" style={{ textAlign: 'right' }}>{it.k.length ? `${Math.round(it.pct * 100)}%` : '–'}</span>
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}
