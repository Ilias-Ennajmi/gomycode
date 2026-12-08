'use client';

import { useMemo, useState } from 'react';
import { fr } from '@/core/fr';
import { planImport } from '@/core/importer';
import type { Runner, Settings, Team } from '@/core/types';
import { importRoster } from '../../actions';
import { TEAM_COLORS } from '../../colors';

const I = fr.importer;

/** Aperçu calculé sur place, avec les mêmes règles que le serveur, avant d'envoyer quoi que ce soit. */
export function ImportForm({ teams, runners, settings }: { teams: Team[]; runners: Runner[]; settings: Settings }) {
  const [text, setText] = useState('');
  const plan = useMemo(() => {
    if (text.trim() === '') return null;
    let n = 0;
    return planImport(text, { teams, runners, settings }, () => `apercu-${++n}`, TEAM_COLORS);
  }, [text, teams, runners, settings]);
  const nothing = plan !== null && plan.issues.length === 0 && plan.counts.newRunners + plan.counts.updatedRunners + plan.counts.newTeams === 0;

  return (
    <form action={importRoster} className="card form">
      <label className="f f-wide">
        {I.paste}
        <textarea name="text" rows={8} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="import-text" />
      </label>
      <label className="f f-wide">
        {I.file}
        <input
          type="file" accept=".csv,.tsv,.txt,text/csv,text/plain"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setText(await f.text());
          }}
        />
      </label>

      {plan && (
        <div className="f-wide">
          <h2>{I.preview}</h2>
          {plan.issues.length > 0
            ? <p className="flash" data-tone="err" role="alert">{I.errors(plan.issues.length)}</p>
            : <p className="flash" data-tone="ok" role="status">{nothing ? I.nothing : I.summary(plan.counts.newTeams, plan.counts.newRunners, plan.counts.updatedRunners)}</p>}
          {plan.rows.length === 0 && plan.issues.map((i) => <p key={i.line} className="flash" data-tone="err">{i.message}</p>)}
          {plan.rows.length > 0 && (
            <div className="table-scroll">
              <table className="import-table">
                <thead>
                  <tr><th>{I.line}</th><th>{I.team}</th><th>{I.treadmill}</th><th>{I.name}</th><th>{I.bib}</th><th>{I.phone}</th><th>{I.status}</th></tr>
                </thead>
                <tbody>
                  {plan.rows.map((r) => (
                    <tr key={r.line} data-status={r.status}>
                      <td className="num">{r.line}</td>
                      <td>{r.team}{r.teamIsNew && <span className="chip-new">{I.newTeam}</span>}</td>
                      <td className="num">{r.treadmill || (r.teamIsNew ? '' : teams.find((t) => t.name.toLowerCase() === r.team.toLowerCase())?.treadmill)}</td>
                      <td>{r.firstName} {r.lastName}</td>
                      <td className="num">{r.bib}</td>
                      <td className="num">{r.phone}</td>
                      <td>{r.status === 'error' ? <strong className="import-err">{r.message}</strong> : r.status === 'new' ? I.isNew : I.isUpdate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <div className="form-foot f-wide">
        <button className="b b-main" disabled={!plan || plan.issues.length > 0 || nothing}>{I.submit}</button>
      </div>
    </form>
  );
}
