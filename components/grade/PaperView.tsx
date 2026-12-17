'use client';
/* One scanned paper, in a drawer: the score and whether it passed, the student's name, and every item: what was read,
   what the key says, and a tap to fix a reading. Rows stay plain; a small mark at the end says right, wrong, blank or
   what needs a look (two marks, faint, erased, a stray mark, not in the photo). "To check" and "Wrong" show those
   rows alone, and a row stays listed after it is fixed, so a tap never makes it jump away. */
import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, PencilSimple, Trash, Warning, X } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import Panel from './Panel';
import { FLAG, GradeExam, Paper, passMark, rosterNames, scorePaper, sheetKey, sheetQuestions, Verdict, verdictOf } from '@/lib/omr/store';

const STATUS: Record<string, string> = { multi: 'Two marks', faint: 'Faint', erased: 'Erasure', stray: 'Stray mark', unreadable: 'Not in photo', blank: 'Blank' };
type Filter = 'all' | 'check' | 'wrong';

export function ScoreRing({ score, total, passed, size = 52 }: { score: number; total: number; passed: boolean; size?: number }) {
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
  const cur = p || last;
  if (!cur) return null;

  const s = scorePaper(e, cur.answers, cur.overrides);
  const mark = passMark(e, s.total); const passed = s.total > 0 && s.score >= mark;
  const rows = cur.answers.map(a => {
    const k = key[a.q] || []; const got = cur.overrides[a.q] ?? a.marked; const fixed = !!cur.overrides[a.q];
    const flagged = !fixed && FLAG.includes(a.status);
    return { a, k, got, fixed, v: verdictOf(k, got, flagged) as Verdict };
  });
  const n = (v: Verdict) => rows.filter(r => r.v === v).length;
  const shown = filter === 'all' ? rows : rows.filter(r => pinned.has(r.a.q));
  const setF = (f: Filter) => { setFilter(f); setPinned(new Set(rows.filter(r => r.v === (f === 'check' ? 'check' : 'wrong')).map(r => r.a.q))); };

  const pick = (q: number, l: string) => {
    const a = cur.answers.find(x => x.q === q)!; const got = cur.overrides[q] ?? a.marked;
    const next = got.length === 1 && got[0] === l ? [] : [l];
    const o = { ...cur.overrides };
    if (next.join() === a.marked.join() && !FLAG.includes(a.status)) delete o[q]; else o[q] = next;
    onChange({ ...cur, overrides: o, ...scorePaper(e, cur.answers, o) });
  };

  return (
    <Panel open={!!p} onClose={onClose} width={660}
      lead={<ScoreRing score={s.score} total={s.total} passed={passed} />}
      title={cur.name || 'No name yet'}
      description={<>{s.score} of {s.total}{s.total ? <> · <span className={passed ? 'pv-pass' : 'pv-fail'}>{passed ? 'Passed' : 'Failed'}</span> <span className="faint">(pass mark {mark})</span></> : ' · set the answer key to score it'}</>}
      footer={<button className="btn ghost danger" onClick={onDelete}><Icon i={Trash} s={15} />Delete this paper</button>}>
      <label className="field pv-name">Student name
        <input className="input" value={cur.name} placeholder={names.length ? 'Type or pick from the class list' : 'Type the name written on the sheet'} list="roster-names" onChange={ev => onChange({ ...cur, name: ev.target.value })} />
        <datalist id="roster-names">{names.map(x => <option key={x} value={x} />)}</datalist>
      </label>

      <div className="pv-sum">
        <span><Icon i={Check} s={14} w="bold" className="ic-right" /><b>{n('right')}</b> right</span>
        <span><Icon i={X} s={14} w="bold" className="ic-wrong" /><b>{n('wrong')}</b> wrong</span>
        <span><Icon i={Minus} s={14} w="bold" className="ic-blank" /><b>{n('blank')}</b> blank</span>
        <span><Icon i={Warning} s={14} w="bold" className="ic-check" /><b>{n('check')}</b> to check</span>
      </div>

      <div className="pv-tools">
        <div className="seg" role="tablist" aria-label="Show">
          <button role="tab" aria-pressed={filter === 'all'} aria-selected={filter === 'all'} onClick={() => setFilter('all')}>All {rows.length}</button>
          <button role="tab" aria-pressed={filter === 'check'} aria-selected={filter === 'check'} disabled={!n('check') && filter !== 'check'} onClick={() => setF('check')}>To check {n('check')}</button>
          <button role="tab" aria-pressed={filter === 'wrong'} aria-selected={filter === 'wrong'} disabled={!n('wrong') && filter !== 'wrong'} onClick={() => setF('wrong')}>Wrong {n('wrong')}</button>
        </div>
        <span className="faint pv-hint">Tap a letter to fix a reading</span>
      </div>
      {filter !== 'all' && !shown.some(r => r.v === (filter === 'check' ? 'check' : 'wrong')) && <p className="pv-done"><Icon i={Check} s={15} w="bold" />{filter === 'check' ? 'All checked.' : 'None left wrong.'}</p>}

      <div className="pv-list">
        {shown.map(({ a, k, got, fixed, v }) => {
          const q = qs[a.q - 1];
          return (
            <div key={a.q} className="pv-row" data-v={v} title={q?.text}>
              <b className="pv-n">{a.q}</b>
              <div className="pv-opts" role="group" aria-label={`Item ${a.q}`}>
                {(q?.choices.map(c => c.l) || []).map(l => (
                  <button key={l} className="pv-opt" aria-pressed={got.includes(l)} data-key={k.includes(l)} data-right={v === 'right'} onClick={() => pick(a.q, l)} aria-label={`${a.q} ${l}${k.includes(l) ? ', the key' : ''}`}>{l}</button>
                ))}
              </div>
              <span className="pv-v">
                {fixed && <><Icon i={PencilSimple} s={13} />Fixed</>}
                {!fixed && v === 'right' && <Icon i={Check} s={15} w="bold" className="ic-right" />}
                {!fixed && v === 'wrong' && <Icon i={X} s={15} w="bold" className="ic-wrong" />}
                {!fixed && v === 'blank' && <><Icon i={Minus} s={14} className="ic-blank" />Blank</>}
                {v === 'check' && <><Icon i={Warning} s={14} w="fill" className="ic-check" />{STATUS[a.status]}</>}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
