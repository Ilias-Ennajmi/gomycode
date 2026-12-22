import 'server-only';
import { cache } from 'react';
import { getStore } from './store';

/**
 * La course, lue une seule fois par affichage de page : l'en-tête et la page partagent la même lecture
 * au lieu d'interroger la base chacun de son côté.
 */
export const loadForRequest = cache(() => getStore().load());
