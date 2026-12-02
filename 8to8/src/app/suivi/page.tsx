import type { Metadata, Viewport } from 'next';
import { Suivi } from './Suivi';

export const metadata: Metadata = { title: '8 to 8 · Classement en direct' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#000064' };

export default function SuiviPage() {
  return <Suivi />;
}
