import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { fr } from '@/core/fr';
import { formatHm, formatKm, formatPace } from '@/core/km';
import type { RankRow } from '@/core/stats';
import type { RunnerResult } from '@/core/share';
import type { Team } from '@/core/types';

const S = fr.share;

/** Taille portrait d'Instagram et de WhatsApp : passe partout sans être recadrée. */
export const OG_SIZE = { width: 1080, height: 1350 };

const NAVY = '#000064';
const NAVY_DEEP = '#00003c';
const VOLT = '#ffe600';
const MIST = '#c9cbe8';

type Assets = { fonts: { name: string; data: Buffer; weight: 600 | 700 | 800; style: 'normal' | 'italic' }[]; asics: string; planet: string };
let cached: Promise<Assets> | null = null;

function assets(): Promise<Assets> {
  cached ??= (async (): Promise<Assets> => {
    const root = process.cwd();
    const font = (f: string) => readFile(join(root, 'assets/og', f));
    const logo = async (f: string) => `data:image/png;base64,${(await readFile(join(root, 'public/brand', f))).toString('base64')}`;
    const [display, condensed, body, asics, planet] = await Promise.all([
      font('barlow-condensed-latin-800-italic.woff'), font('barlow-condensed-latin-700-normal.woff'), font('barlow-latin-600-normal.woff'),
      logo('asics-white.png'), logo('planet-sport-white.png'),
    ]);
    return {
      fonts: [
        { name: 'Display', data: display, weight: 800, style: 'italic' },
        { name: 'Condensed', data: condensed, weight: 700, style: 'normal' },
        { name: 'Body', data: body, weight: 600, style: 'normal' },
      ],
      asics, planet,
    };
  })().catch((e) => { cached = null; throw e; });
  return cached!;
}

function Frame({ a, children, footer }: { a: Assets; children: React.ReactNode; footer: string }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: `linear-gradient(160deg, ${NAVY} 0%, ${NAVY_DEEP} 100%)`, color: 'white', fontFamily: 'Body', padding: '64px 72px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <img src={a.asics} width={190} height={60} alt="" />
        <img src={a.planet} width={300} height={45} alt="" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, marginTop: 48 }}>{children}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'Condensed', fontSize: 30, color: MIST, letterSpacing: 2, textTransform: 'uppercase' }}>
        <span>{footer}</span>
        <span style={{ color: VOLT }}>#8to8</span>
      </div>
    </div>
  );
}

function Title({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ fontFamily: 'Condensed', fontSize: 34, color: VOLT, letterSpacing: 3, textTransform: 'uppercase' }}>{kicker}</div>
      <div style={{ fontFamily: 'Display', fontStyle: 'italic', fontSize: 120, lineHeight: 1, textTransform: 'uppercase', marginTop: 8 }}>{title}</div>
    </div>
  );
}

export type RankingImageInput = { name: string; date: string; final: boolean; rows: RankRow[]; teamById: Map<string, Team> };

/** Le classement des équipes, à publier sur les réseaux. */
export async function rankingImage(p: RankingImageInput): Promise<ImageResponse> {
  const a = await assets();
  const rows = p.rows.slice(0, 10);
  const big = rows.length <= 6;
  return new ImageResponse(
    (
      <Frame a={a} footer={p.date}>
        <Title kicker={p.final ? S.final : S.provisional} title={p.name} />
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 48, gap: big ? 18 : 10 }}>
          {rows.map((r) => {
            const t = p.teamById.get(r.teamId);
            const first = r.rank === 1;
            return (
              <div key={r.teamId} style={{ display: 'flex', alignItems: 'center', background: first ? VOLT : 'rgba(255,255,255,0.08)', color: first ? NAVY : 'white', borderRadius: 14, padding: big ? '22px 28px' : '12px 24px' }}>
                <div style={{ display: 'flex', width: 14, alignSelf: 'stretch', background: t?.color ?? MIST, borderRadius: 7, marginRight: 24 }} />
                <div style={{ display: 'flex', fontFamily: 'Display', fontStyle: 'italic', fontSize: big ? 64 : 46, width: big ? 80 : 64 }}>{r.rank}</div>
                <div style={{ display: 'flex', flexGrow: 1, fontFamily: 'Condensed', fontSize: big ? 50 : 38, textTransform: 'uppercase' }}>{t?.name ?? '—'}</div>
                <div style={{ display: 'flex', fontFamily: 'Display', fontStyle: 'italic', fontSize: big ? 58 : 42 }}>{`${formatKm(r.totalDam)} km`}</div>
              </div>
            );
          })}
        </div>
      </Frame>
    ),
    { ...OG_SIZE, fonts: a.fonts, headers: { 'Cache-Control': 'private, no-store' } },
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '50%', marginTop: 36 }}>
      <div style={{ fontFamily: 'Condensed', fontSize: 30, color: MIST, letterSpacing: 2, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontFamily: 'Display', fontStyle: 'italic', fontSize: 72, lineHeight: 1.05 }}>{value}</div>
    </div>
  );
}

/** La carte de résultat d'un coureur, à partager après la course. */
export async function runnerImage(r: RunnerResult, p: { name: string; date: string }): Promise<ImageResponse> {
  const a = await assets();
  return new ImageResponse(
    (
      <Frame a={a} footer={`${p.name} · ${p.date}`}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontFamily: 'Condensed', fontSize: 34, color: VOLT, letterSpacing: 3, textTransform: 'uppercase' }}>{S.kicker}</div>
          <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'Display', fontStyle: 'italic', fontSize: 104, lineHeight: 0.95, textTransform: 'uppercase', marginTop: 12 }}>
            <span>{r.firstName}</span>
            <span>{r.lastName}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 22, fontFamily: 'Condensed', fontSize: 40, textTransform: 'uppercase' }}>
            <div style={{ display: 'flex', width: 28, height: 28, borderRadius: 14, background: r.teamColor, marginRight: 16 }} />
            <span>{r.teamName}</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 56 }}>
          <div style={{ fontFamily: 'Condensed', fontSize: 34, color: MIST, letterSpacing: 2, textTransform: 'uppercase' }}>{S.distance}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', fontFamily: 'Display', fontStyle: 'italic', color: VOLT }}>
            <span style={{ fontSize: 230, lineHeight: 0.9 }}>{formatKm(r.dam)}</span>
            <span style={{ fontSize: 90, marginLeft: 18 }}>km</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          <Stat label={S.time} value={formatHm(r.runMs)} />
          <Stat label={S.bestPace} value={r.bestPaceMsPerKm ? formatPace(100, r.bestPaceMsPerKm) : '—'} />
          <Stat label={S.teamRank} value={S.rankOf(r.teamRank, r.teamCount)} />
          <Stat label={S.teamTotal} value={`${formatKm(r.teamDam)} km`} />
        </div>
      </Frame>
    ),
    { ...OG_SIZE, fonts: a.fonts, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
