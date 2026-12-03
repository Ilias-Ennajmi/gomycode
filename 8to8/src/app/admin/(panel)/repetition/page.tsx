import { redirect } from 'next/navigation';

/** L'ancienne page Répétition : elle vit maintenant en bas des Réglages, sous « Test ». */
export default function Repetition() {
  redirect('/admin/reglages#test');
}
