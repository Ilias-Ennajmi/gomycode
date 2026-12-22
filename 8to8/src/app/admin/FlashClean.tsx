'use client';

import { useEffect } from 'react';

/** Retire ?ok=… / ?err=… de l'adresse une fois le message affiché : un rechargement ne le remontre pas. */
export function FlashClean() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('ok') && !url.searchParams.has('err')) return;
    url.searchParams.delete('ok');
    url.searchParams.delete('err');
    window.history.replaceState(window.history.state, '', url.pathname + (url.search ? url.search : '') + url.hash);
  }, []);
  return null;
}
