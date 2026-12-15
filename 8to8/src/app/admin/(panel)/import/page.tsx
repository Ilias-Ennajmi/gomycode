import { requireRole } from '@/core/session';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { Flash, type FlashParams } from '../../Flash';
import { ImportForm } from './ImportForm';

const I = fr.importer;

export default async function ImportPage({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const { teams, runners, settings: { vault: _vault, ...settings } } = await getStore().load();
  return (
    <>
      <h1>{I.title}</h1>
      <Flash {...flash} />
      <section className="card import-help">
        <p>{I.intro}</p>
        <p className="muted">{I.columns}</p>
        <p className="muted">{I.again}</p>
        <p><a className="b b-line" href="/modele-import.csv" download>{I.template}</a></p>
      </section>
      <ImportForm teams={teams} runners={runners} settings={settings} />
    </>
  );
}
