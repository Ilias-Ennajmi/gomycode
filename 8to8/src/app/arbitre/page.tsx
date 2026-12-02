import type { Metadata } from 'next';
import { fr } from '@/core/fr';
import { requireRole } from '@/core/session';
import { logoutReferee } from '../auth';
import { Referee } from './Referee';
import { RegisterSw } from './RegisterSw';

export const metadata: Metadata = {
  title: `${fr.referee.title} · 8 to 8`,
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
};

export default async function Arbitre() {
  await requireRole('referee');
  return (
    <>
      <RegisterSw />
      <Referee logout={logoutReferee} />
    </>
  );
}
