'use client';
/* One scanned paper, in a drawer: the score, the student's name, and every item. The student's mark is filled in ink,
   the way a pencil fills a bubble; the key wears a clay ring. A tap on a letter fixes a reading. "To check" and "Wrong"
   show those rows alone, and a row stays listed after it is fixed, so a tap never makes it jump away. */
import { useEffect, useMemo, useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';
import { FLAG, GradeExam, Paper, paperVerdict, passMark, rosterNames, scorePaper, sheetKey, sheetQuestions, Verdict, verdictOf } from '@/lib/omr/store';

const STATUS: Record<string, string> = { multi: '2 marks', faint: 'Faint', erased: 'Erased', stray: 'Stray', unreadable: 'Unread', unsure: 'Unclear' };
const STATUS_LONG: Record<string, string> = { multi: 'Two marks', faint: 'A faint mark', erased: 'An erasure', stray: 'A stray mark', unreadable: 'Not in the photo', unsure: 'A mark the scanner could read either way' };
type Filter = 'all' | 'check' | 'wrong';

export function ScoreRing({ score, total, passed, size = 54 }: { score: number; total: number; passed: boolean; size?: number }) {
  return (
    <div className="score-ring" data-pass={passed} style={{ '--p': total ? Math.round(100 * score / total) : 0, width: size, height: size } as React.CSSProperties}>{score}</div>
  );
}

export default function PaperView({ e, p, onChange, onDelete, onClose }: { e: GradeExam; p: Paper | null; onChange: (p: Paper) => void; onDelete: () => void; onClose: () => void }) {
  // keep showing the paper while the drawer slides away
  const [last, setLast] = useState<Paper | null>(p);
  useEffect(() => { if (p) setLast(p); }, [p]);
  const [filter, setFilter] = useState<Filter>('all');
  const [pinned, setPinned] = useState<Set<number>>(new Set());
  useEffect(() => { setFilter('all'); setPinned(new Set()); }, [p?.id]);
  const key = useMemo(() => sheetKey(e), [e]);
  const qs = useMemo(() => sheetQuestions(e), [e]);
  const names = useMemo(() => rosterNames(e), [e]);
  const most = useMemo(() => Math.max(2, ...qs.map(q => q.choices.length)), [qs]);
  const cur = p || last;
  if (!cur) return null;

  const s = scorePaper(e, cur.answers, cur.overrides);
  const mark = passMark(e, s.total); const verdict = paperVerdict(e, cur.answers, cur.overrides); const passed = verdict === 'pass';
  const rows = cur.answers.map(a => {
    const k = key[a.q] || []; const got = cur.overrides[a.q] ?? a.marked; const fixed = !!cur.overrides[a.q];
    const flagged = !fixed && FLAG.includes(a.status);
    return { a, k, got, fixed, v: verdictOf(k, got, flagged) as Verdict };
  });
  const isWrong = (v: Verdict) => v === 'wrong' || v === 'blank';
  const nCheck = rows.filter(r => r.v === 'check').length, nWrong = rows.filter(r => isWrong(r.v)).length;
  const shown = filter === 'all' ? rows : rows.filter(r => pinned.has(r.a.q));
  const setF = (f: Filter) => { setFilter(f); setPinned(new Set(rows.filter(r => (f === 'check' ? r.v === 'check' : isWrong(r.v))).map(r => r.a.q))); };
  const left = filter === 'check' ? shown.filter(r => r.v === 'check').length : filter === 'wrong' ? shown.filter(r => isWrong(r.v)).length : -1;

  const pick = (q: number, l: string) => {
    const a = cur.answers.find(x => x.q === q)!; const got = cur.overrides[q] ?? a.marked;
    const next = got.length === 1 && got[0] === l ? [] : [l];
    const o = { ...cur.overrides };
    if (next.join() === a.marked.join() && !FLAG.includes(a.status)) delete o[q]; else o[q] = next;
    onChange({ ...cur, overrides: o, ...scorePaper(e, cur.answers, o) });
  };

  return (
    <Panel open={!!p} onClose={onClose} width={680}
      lead={<ScoreRing score={s.score} total={s.total} passed={verdict !== 'fail'} />}
      title={cur.name || 'No name yet'}
      description={s.total ? `${s.score} of ${s.total} · ${verdict === 'check' ? 'the flagged marks decide it' : passed ? 'passed' : 'failed'}, pass at ${mark}` : 'Set the key to score it'}
      footer={<button className="btn ghost danger" onClick={onDelete}><Ico n="trash" s={17} />Delete paper</button>}>
      <label className="field pv-name">Name
        <input className="input" value={cur.name} placeholder={names.length ? 'Type or pick from the class list' : 'As written on the sheet'} list="roster-names" onChange={ev => onChange({ ...cur, name: ev.target.value })} />
        <datalist id="roster-names">{names.map(x => <option key={x} value={x} />)}</datalist>
      </label>

      <div className="pv-tools">
        <div className="seg" role="tablist" aria-label="Show">
          <button role="tab" aria-pressed={filter === 'all'} aria-selected={filter === 'all'} onClick={() => setFilter('all')}>All</button>
          <button role="tab" aria-pressed={filter === 'check'} aria-selected={filter === 'check'} disabled={!nCheck && filter !== 'check'} onClick={() => setF('check')}>To check <span className="pv-c">{nCheck}</span></button>
          <button role="tab" aria-pressed={filter === 'wrong'} aria-selected={filter === 'wrong'} disabled={!nWrong && filter !== 'wrong'} onClick={() => setF('wrong')}>Wrong <span className="pv-c">{nWrong}</span></button>
        </div>
        <span className="pv-legend" aria-hidden><i className="pv-l-got" />Read <i className="pv-l-key" />Key</span>
      </div>
      {left === 0 && <p className="pv-done"><Ico n="check" s={18} />{filter === 'check' ? 'All checked.' : 'Nothing left wrong.'}</p>}

      <div className="pv-list" data-single={shown.length <= 8 || undefined} style={{ '--n': most, '--rows': Math.ceil(shown.length / 2) } as React.CSSProperties}>
        {shown.map(({ a, k, got, fixed, v }) => {
          const q = qs[a.q - 1];
          return (
            <div key={a.q} className="pv-row" data-v={v} data-tip={q?.text || undefined}>
              <b className="pv-n">{a.q}</b>
              <div className="pv-opts" role="group" aria-label={`Item ${a.q}`}>
                {(q?.choices.map(c => c.l) || []).map(l => (
                  <button key={l} className="pv-opt" aria-pressed={got.includes(l)} data-key={k.includes(l)} onClick={() => pick(a.q, l)} aria-label={`${a.q} ${l}${k.includes(l) ? ', the key' : ''}`}>{l}</button>
                ))}
              </div>
              <span className="pv-v">
                {v === 'check' ? <span className="pv-flag" data-tip={STATUS_LONG[a.status]}><Ico n="warn" s={15} />{STATUS[a.status]}</span>
                  : fixed ? <><Ico n="pencil" s={15} />Fixed</>
                  : v === 'right' ? <Ico n="check" s={17} className="pv-right" title="Right" />
                  : v === 'wrong' ? <Ico n="x" s={16} className="pv-wrong" title="Wrong" />
                  : v === 'blank' ? 'Blank' : null}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
