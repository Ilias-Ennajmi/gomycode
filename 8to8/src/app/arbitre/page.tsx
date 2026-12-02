import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { logoutReferee } from '../auth';
import { Referee } from './Referee';

export const metadata = { title: `${fr.referee.title} · 8 to 8` };

export default async function Arbitre() {
  await requireRole('referee');
  return <Referee logout={logoutReferee} />;
}
