import { requireRole } from '@/core/session';

export default async function Arbitre() {
  await requireRole('referee');
  return <main>Arbitre</main>;
}
