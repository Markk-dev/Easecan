'use client';
/* One scanned paper: what was read, what the key says, and fixes. Flagged items (two marks, faint, erased, unreadable)
   are tinted; clicking a choice overrides the reading for that item only. */
import { useEffect, useMemo } from 'react';
import { Trash, X } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { FLAG, GradeExam, Paper, rosterMap, scorePaper, sheetKey, sheetQuestions } from '@/lib/omr/store';

const STATUS: Record<string, string> = { multi: 'Two marks', faint: 'Faint', erased: 'Erasure', unreadable: 'Not in photo', blank: 'Blank' };

export default function PaperView({ e, p, onChange, onDelete, onClose }: { e: GradeExam; p: Paper; onChange: (p: Paper) => void; onDelete: () => void; onClose: () => void }) {
  const key = useMemo(() => sheetKey(e), [e]);
  const qs = useMemo(() => sheetQuestions(e), [e]);
  const roster = useMemo(() => rosterMap(e), [e]);
  const s = scorePaper(e, p.answers, p.overrides);
  useEffect(() => { const k = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const pick = (q: number, l: string) => {
    const a = p.answers.find(x => x.q === q)!; const got = p.overrides[q] ?? a.marked;
    const next = got.length === 1 && got[0] === l ? [] : [l];
    const o = { ...p.overrides };
    if (next.join() === a.marked.join() && !FLAG.includes(a.status)) delete o[q]; else o[q] = next;
    const sc = scorePaper(e, p.answers, o); onChange({ ...p, overrides: o, ...sc });
  };
  const flagged = p.answers.filter(a => !p.overrides[a.q] && FLAG.includes(a.status)).length;
  return (
    <div className="scrim" onMouseDown={ev => ev.target === ev.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-label="Paper" style={{ width: 'min(860px, 100%)', maxHeight: '90vh', overflow: 'auto', padding: 20 }}>
        <div className="row between" style={{ alignItems: 'flex-start', marginBottom: 14 }}>
          <div className="row" style={{ gap: 14 }}>
            <div className="score-ring" style={{ '--p': s.total ? Math.round(100 * s.score / s.total) : 0 } as React.CSSProperties}>{s.score}</div>
            <div className="stack" style={{ gap: 4 }}>
              <input className="input" value={p.name} placeholder="Student name" onChange={ev => onChange({ ...p, name: ev.target.value })} style={{ width: 260, fontWeight: 600 }} list="roster-names" />
              <datalist id="roster-names">{[...roster.values()].map(n => <option key={n} value={n} />)}</datalist>
              <div className="row" style={{ gap: 6 }}>
                <input className="input" value={p.studentId} placeholder="ID" onChange={ev => { const id = ev.target.value; onChange({ ...p, studentId: id, name: p.name || roster.get(id.replace(/\D/g, '')) || '' }); }} style={{ width: 140, height: 28, fontSize: 12 }} />
                <span className="muted" style={{ fontSize: 12 }}>{s.score} of {s.total}{flagged ? ` · ${flagged} to check` : ''}</span>
              </div>
            </div>
          </div>
          <div className="row">
            <button className="btn ghost sm danger" onClick={onDelete}><Icon i={Trash} s={14} />Delete</button>
            <button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><Icon i={X} s={16} /></button>
          </div>
        </div>
        <div className="ans-grid">
          {p.answers.map(a => {
            const k = key[a.q] || []; const got = p.overrides[a.q] ?? a.marked; const over = !!p.overrides[a.q];
            const flag = !over && FLAG.includes(a.status); const right = k.length > 0 && got.length === 1 && k.includes(got[0]);
            const q = qs[a.q - 1];
            return (
              <div key={a.q} className="ans" data-s={flag ? 'flag' : k.length && !right ? 'wrong' : 'ok'} title={flag ? STATUS[a.status] : q?.text}>
                <b style={{ textAlign: 'right' }}>{a.q}</b>
                <div className="k-opts" style={{ gap: 3 }}>
                  {(q?.choices.map(c => c.l) || []).map(l => (
                    <button key={l} className="k-opt" aria-pressed={got.includes(l)} data-key={k.includes(l)} data-right={right} onClick={() => pick(a.q, l)} aria-label={`${a.q} ${l}`}>{l}</button>
                  ))}
                </div>
                <span className="faint" style={{ fontSize: 11 }}>{over ? 'fixed' : flag ? STATUS[a.status] : a.status === 'blank' ? 'blank' : ''}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
