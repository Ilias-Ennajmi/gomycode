import { redirect } from 'next/navigation';

/** L'ancienne adresse de la répétition : elle a maintenant sa page, « Test », à côté de « Se déconnecter ». */
export default function Repetition() {
  redirect('/admin/test');
}
