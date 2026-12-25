"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

// Bump the version when there's something new to say; the sheet shows once per version.
export const WHATS_NEW_VERSION = "2026.12.25";
const SEEN_KEY = "whats-new-seen";

export const WHATS_NEW: { title: string; text: string }[] = [
  {
    title: "Minutes that match how you read",
    text: "Reading times now follow your own speed, learned from the articles you read to the end. Prefer to set it yourself? Settings → Reading comfort → Reading speed.",
  },
  {
    title: "Follow Bluesky and Mastodon",
    text: "In Discover, type a handle like @name@mastodon.social or name.bsky.social and follow the account like any other source.",
  },
  {
    title: "Lighter pictures",
    text: "Pictures are shrunk to the size they're shown at before they reach your phone, so lists load faster and use less data.",
  },
  {
    title: "Settings you can search and fold",
    text: "Settings has a search box now, and every section folds away by tapping its name. The bars over your lists are solid instead of blurred, which scrolls smoother on phones.",
  },
  {
    title: "A faster start",
    text: "Opening Reader asks for less, and the sources list no longer scans every article each time. Marking something read or saving it answers instantly instead of waiting for the connection.",
  },
  {
    title: "Swipe the way you like",
    text: "Settings → Personalise: with card swipes on, choose what a swipe to the right and to the left does: Read later, Mark read, Archive or nothing. Left-handed? Swap them.",
  },
  {
    title: "Mark read as you scroll",
    text: "A new switch in Settings → Personalise: articles that scroll off the top of a list are marked read, with an Undo. Off until you turn it on.",
  },
  {
    title: "Mark everything above as read",
    text: "Hold a card (or right-click it) and choose Mark everything above as read: the quick way to clear a list down to where you stopped.",
  },
  {
    title: "Episodes download by themselves",
    text: 'In the player\'s ⋯, tick "Download new episodes on Wi-Fi" for a show: its two newest unplayed episodes are kept on your phone whenever Reader is open on Wi-Fi, up to the storage limit you set in Downloads. Finished ones delete themselves.',
  },
  {
    title: "Sound effects on streams too",
    text: "Voice boost and Trim silences now work on streamed episodes when the show's server allows it, not only on downloads. When it doesn't, the episode simply plays as it is.",
  },
  {
    title: "Longer transcripts, better titles",
    text: "Transcripts that were cut short are continued, and now go up to 75 minutes for videos and 100 for episodes. Plain YouTube titles are looked up for videos up to two weeks old. Search by meaning now looks through everything you've stored.",
  },
  {
    title: "Natural voice in Listen to Later",
    text: 'Listen to Later has the "AI" switch too: your queue read by the natural voice, with the phone\'s voice as the backup.',
  },
  {
    title: "Everything Reader can do",
    text: "Settings → Help has a searchable list of every feature and where to find it, with a button that takes you there. Handy for what hides behind ⋯ menus and long-presses.",
  },
  {
    title: "French, everywhere",
    text: "The whole interface now follows Settings → Language: lists, the reader, the player, News, Discover, settings, messages. Articles stay in their own language.",
  },
  {
    title: "No more frozen start",
    text: "On a weak connection the app used to sit on its logo until the network gave up. It now shows your saved copy after a few seconds and refreshes behind it. If it ever fails to open, a screen offers to try again or reset the saved copy.",
  },
  {
    title: "Unlock with your fingerprint",
    text: "Settings → App → Add a passkey: after that, the sign-in page opens with your fingerprint, face or PIN. The password still works.",
  },
  {
    title: "Restore a backup",
    text: "Settings → Your data → Restore a backup puts back the sources, highlights, saved articles and rules from a backup file. It only adds what's missing.",
  },
  {
    title: "A natural voice for Listen",
    text: "In the reader, Listen and tap \"AI\" in the bar at the bottom: the article is read by a natural AI voice instead of the phone's robot one, a minute at a time. What it has read stays on your device, so listening again is instant. When the AI is busy it carries on with the phone's voice.",
  },
  {
    title: "Search by meaning",
    text: 'Searching? Tap "By meaning" to find articles about what you typed even when they use other words ("sleep and memory" finds "why naps help you learn").',
  },
  {
    title: "Your month in review",
    text: "The recap has a Month side: thirty days of reading, the month's biggest stories and your highlights, with a notification on the 1st.",
  },
  {
    title: "Morning digest, at your time",
    text: "The morning notification now lists the top three stories and what's waiting (Later, new episodes). Choose when it comes in Settings → Notifications.",
  },
  {
    title: "Highlights to Readwise and Notion",
    text: "Highlights → Send to…: paste your Readwise token or a Notion integration secret and database, and your highlights go there, new ones every hour after that.",
  },
  {
    title: "Download episodes",
    text: "The arrow in the full-screen player keeps an episode on your phone, to listen with no connection (seeking works too). Podcasts → ⋯ → Downloads lists them; each one goes away by itself once you've listened to the end. A few shows' servers don't allow browsers to save files: the app tells you when that's the case.",
  },
  {
    title: "Car mode",
    text: "The car in the player opens huge buttons (back 15, play, ahead 30, next episode) on a black screen that stays on while you drive.",
  },
  {
    title: "Voice boost and shorter silences",
    text: "In the player's ⋯: Voice boost evens out quiet and loud voices and makes speech clearer; Trim silences speeds through pauses and shows how much time it saved. They work on downloaded episodes.",
  },
  {
    title: "YouTube titles without the bait",
    text: 'Videos take the plain title written by the DeArrow community when there is one; the creator\'s own title is still shown under it in the reader. Settings → Personalise → "Plain YouTube titles" switches it off.',
  },
  {
    title: "Read along, in step",
    text: "New transcripts come sentence by sentence, each with the second it starts, so the lit phrase stays with the voice instead of drifting through a paragraph. Episodes and videos you've played or saved get theirs first, and their older transcripts are redone the same way in the background.",
  },
  {
    title: "5 minutes from Later",
    text: 'The Later tab has its own "5 min" pill (also in its ⋯ menu): the pile comes only from what you saved. Switch to "Later and For You" in the sheet to widen it.',
  },
  {
    title: "More of the app in French",
    text: "Reading sessions, triage, the player's controls and cards, the transcript, snooze and the reader's ⋯ menu now follow Settings → Language.",
  },
  {
    title: "Read along, like lyrics",
    text: 'The transcript of a podcast or video now comes in short phrases in a small box that follows the voice: the phrase being said is bright and its words light up as they\'re spoken. Scroll back to reread; "Back to now" rejoins. Tap any phrase to jump there. The expand button shows it full screen, with search.',
  },
  {
    title: "5 minutes, done right",
    text: 'Tap "5 min" next to the greeting on For You: your pile shows as cards (5, 10, 20 or 30 minutes), swap any card or shuffle, then Start. Read, then swipe (or tap the big next card) to the next one; leave whenever you like and a pill brings you back to where you were.',
  },
  {
    title: "Calmer For You header and smarter triage",
    text: "Unread, alerts and the review are one quiet line under the greeting instead of a row of buttons. In triage, opening an article no longer ends it: come back and you're on the next card.",
  },
  {
    title: "Swipe between tabs",
    text: 'On a phone, swipe a list or a front page sideways to move to the next or previous tab, in the bottom bar\'s order. Stories, chips, the news slider and the scrubber keep their own swipe. Prefer swiping cards for Later and read? Settings → Personalise → "Swipe cards for Later and read". On a keyboard, [ and ] do the same.',
  },
  {
    title: "Roomier lists",
    text: "Every list now opens as rows with a bigger picture on the left, a touch more space, slightly larger headlines and two lines of summary. Magazine is still in the chip row, now with one big picture per day. Compact density in Settings tightens it back up.",
  },
  {
    title: "Sponsors skipped",
    text: "YouTube videos jump over sponsor reads marked by the SponsorBlock community, and episodes over chapters named like ads or the transcript's \"brought to you by…\" stretches. A note says how long was skipped, with Undo. They show in amber on the player's scrubber. Turn it off in Settings → Personalise or the player's ⋯.",
  },
  {
    title: "Quick look and source pop-ups",
    text: "Long-press a card (or right-click it) for a quick look: the picture, the length and a few lines of the piece, with every action under it. Tap a source's name in an article, or About in that menu, for its pop-up: cover, rhythm, latest items, and Open, Mute or Unfollow.",
  },
  {
    title: 'Triage and "Got 5 minutes?"',
    text: '⋯ → Triage unread shows a list\'s unread one at a time: swipe right to keep it for Later, left to skip it (marked read), Undo for the last one. On For You, "Got 5 minutes?" builds a pile that fits 5, 10, 20 or 30 minutes from Later and your best unread.',
  },
  {
    title: "Continue listening, and previews everywhere",
    text: "The Podcasts tab opens on the episodes you started, with the time left. In Find episodes, tap a show's name or cover to look inside it; in Starter packs, tap any source of a picked pack.",
  },
  {
    title: "Look inside before you follow",
    text: "In Discover, tap a podcast, channel or site (not the Follow button) to open a preview: the cover, what it's about, how often it publishes and its latest episodes, videos or posts. Play an episode as a sample, then follow from the preview or close it and keep browsing.",
  },
  {
    title: "A real podcast player",
    text: "Tap an episode and it opens full screen: artwork, a scrubber with the chapter playing, Skip ahead to the next chapter, snip, share. Scroll for Read along (the transcript following the voice, full screen with search), chapters, key moments, your snips, the show notes, the show, up next, more from the show and similar episodes. Every card folds shut with its chevron and stays that way.",
  },
  {
    title: "Tabs at the bottom",
    text: "On phones the sections moved to a bar at the bottom, where your thumb is, with dots for what's new and Later's count. More than five? The rest are under More. Order and hide them in Settings → Personalise.",
  },
  {
    title: "Videos get the same cards",
    text: "A YouTube video's page now has Read along, chapters, key moments and more from the channel as folding cards, instead of a long transcript at the bottom.",
  },
  {
    title: "Lighter and friendlier",
    text: "The reader, Highlights and Collections now load only when you open them, so the first screen arrives sooner. Lists, the reader, Later, Settings and the login pass an accessibility audit: proper landmarks and headings, headline buttons for keyboards, no controls inside controls, better contrast.",
  },
  {
    title: "Pages, like a book",
    text: "In any article, ⋯ → Pages turns the scroll into pages you tap or swipe through, with a page counter. Scrolling stays the default; switch back the same way.",
  },
  {
    title: "Reading comfort",
    text: "Bionic reading (the start of each word in bold), an easy-to-read font under Aa, larger tap targets, and a theme that goes dark after sunset: all in Settings → Reading comfort and the reader's ⋯ menu.",
  },
  {
    title: "Starter packs",
    text: "New here, or new to a topic? Pick interests and follow a curated bundle for each in one tap, sorted into categories. On the first open, and in Settings → Sources.",
  },
  {
    title: "Shorts, full screen",
    text: "Tap a Short on the YouTube tab and it plays portrait, full screen; swipe up for the next (arrow keys or the wheel on a desktop), save or share from the side, and each one you watch is marked seen.",
  },
  {
    title: "Listen to Later",
    text: "Later → ⋯ → Listen to Later reads your queue aloud, one article after the next, with play, pause, skip and speed, and the lock-screen controls. Articles are marked read as they finish.",
  },
  {
    title: "Collections",
    text: "Group saved articles into named sets (long-press a card or tap the folder in the reader). Later → Collections shows them as cards; publish one and anyone with the link can read it as a clean page.",
  },
  {
    title: "Discussion, pinned searches, EPUB",
    text: "The end of an article now shows the Hacker News and Reddit threads about it. Pin any search to the sidebar as a smart folder with its own unread count. Later → ⋯ → Download as EPUB turns your queue (or a collection) into a book for an e-reader.",
  },
  {
    title: "Snips",
    text: "Hear something worth keeping? Tap the scissors in the player, or press “previous” twice on your earbuds, and the last half-minute becomes a note: what was said, a title, and a play button back to the moment. Snips live in Highlights, join the daily review, and share as a picture.",
  },
  {
    title: "Episode notes and episode search",
    text: "An episode's page now gathers your snips and a search box over its transcript (tap a line to jump there). Podcasts → ⋯ → Find episodes searches episodes, not shows, across your shows and the whole catalogue; play one straight away or follow its show.",
  },
  {
    title: "Your settings follow you",
    text: "Accent, goal, layouts, tabs, language and reading preferences now sync between your phone and your desktop. Desktop has a Settings screen too (the gear in the sidebar footer).",
  },
  {
    title: "Make it yours",
    text: "Settings → Personalise: switch the stories row, goal ring and briefing card on or off, go compact, reorder or hide the top tabs, and pin a category as a tab of its own.",
  },
  {
    title: "Pick a view from the chip row",
    text: "Four little icons next to Unread and Saved: compact list, magazine, big pictures, or a grid of square tiles (the default for podcasts). The stories row now shows only that tab's sources and folds away with the chevron.",
  },
  {
    title: "Stories",
    text: "A row of your sources at the top of For You and each tab. Tap one to flip through its latest unread full screen: tap to advance, hold to pause, swipe sideways for the next source, Read to open.",
  },
  {
    title: "A magazine, not a wall",
    text: "For You and News open as a magazine: a big picture card leads each day, the rest are rows, with serif headlines. Today opens on a full-bleed cover story. Pick Magazine, Compact or Big pictures in any list's ⋯ menu.",
  },
  {
    title: "Your ring, your colour",
    text: "A daily reading goal ring with your streak, on For You and Today (set the goal in Settings). Settings → Appearance now has seven accent colours.",
  },
  {
    title: "Faster, and fine offline",
    text: "The app opens on what you saw last time before it checks for news. Reading, saving and archiving work offline and sync when you're back; long-press a card to keep it offline.",
  },
  {
    title: "En français, si vous voulez",
    text: "Settings → Language switches the interface. Settings → Under the hood shows the build, the database, the last refresh and any errors; Your data → Download a backup saves everything that's yours in one file.",
  },
  {
    title: "Today is your home",
    text: "Continue where you left off, sources to tidy up, and every block can be hidden or moved (the sliders icon). Settings → Start on picks the page the app opens to.",
  },
  {
    title: "Your reading, in numbers",
    text: "Stats in the sidebar: articles, time and highlights over 30 days, by day and by hour, your top sources and your streak.",
  },
  {
    title: "Source pages and smarter search",
    text: "Every source has a page with its settings (For You, full page, mute, alerts). Search understands from:, tag:, is:unread and in:youtube, and remembers recent searches.",
  },
  {
    title: "Ask your reader",
    text: "A new page in the sidebar: ask a question and get an answer from your own feeds, with the articles it came from.",
  },
  {
    title: "Catch me up",
    text: "In any list's ⋯ menu: a few bullets over everything unread, then one tap to mark them read.",
  },
  {
    title: "Smarter reading",
    text: "Select text for Explain, Define or Translate; translate whole articles; see why For You picked a story; AI tag ideas on highlights; and “How this story unfolded” under articles.",
  },
  {
    title: "A real podcast player",
    text: "Tap the bar at the bottom for the full player: chapters, a live transcript, your queue, per-show speed, and a link to share the exact moment.",
  },
  {
    title: "Cards morph into articles",
    text: "Opening an article glides from its card; menus slide up from the bottom on phones.",
  },
  {
    title: "Reading, refined",
    text: "A paper theme, focus mode, a table of contents for long reads, tap pictures to zoom, and “More like this” at the end.",
  },
  {
    title: "Listen to Today",
    text: "The briefing can be read aloud, and the bars hide while you scroll so the page is yours.",
  },
];

/** Once per update: what changed, in a few lines. Also reachable from Settings. */
export function WhatsNew({
  open: forced,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (forced !== undefined) return;
    try {
      // New installs don't get a sheet about things they never had before.
      const seen = localStorage.getItem(SEEN_KEY);
      if (seen === null) localStorage.setItem(SEEN_KEY, WHATS_NEW_VERSION);
      else if (seen !== WHATS_NEW_VERSION) setOpen(true);
    } catch {
      // Not remembered: no sheet.
    }
  }, [forced]);
  const isOpen = forced ?? open;
  const change = (next: boolean) => {
    if (!next) {
      try {
        localStorage.setItem(SEEN_KEY, WHATS_NEW_VERSION);
      } catch {
        // Fine.
      }
    }
    if (onOpenChange) onOpenChange(next);
    else setOpen(next);
  };
  return (
    <Sheet
      open={isOpen}
      onOpenChange={change}
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" /> {t("What's new")}
        </span>
      }
    >
      <ul className="space-y-4 px-3 pt-2">
        {WHATS_NEW.map((item) => (
          <li key={item.title}>
            <p className="text-sm font-semibold">{item.title}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{item.text}</p>
          </li>
        ))}
      </ul>
      <div className="px-3 pt-5">
        <Button className="w-full" onClick={() => change(false)}>
          {t("Nice")}
        </Button>
      </div>
    </Sheet>
  );
}
