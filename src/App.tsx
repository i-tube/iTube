import { SearchControls } from "./SearchControls";
import { searchPrefs, retainedTerms } from "./searchPrivacy";
import { BreakPlanner } from "./BreakPlanner";
import { previewOptions, PreviewOptions } from "./PreviewOptions";
import { episodeSeries as series } from "./Subscriptions";
import { topics as titleTopics } from "./DiscoveryLab";
import { PodcastLibrary, FollowShow } from "./Podcasts";
import { ShortFeeds } from "./ShortFeeds";
import { LocalMatches, languageMatch } from "./Find";
import { tr } from "./locale";
import { BatchStudio } from "./Studio";
import { clearReels, reelTime } from "./motion";
import { age, ChannelTools } from "./ChannelTools";
import { startupSummary } from "./performance";
import { SearchPins } from "./LibrarySearch";
import { Reading, pendingQueue } from "./Reading";
import { useRowMotion } from "./rowMotion";
import { LiveGuide, useDestinations } from "./Live";
import { Review, incomingQueue } from "./Transfer";
import { Album, SubscriptionStudio } from "./Studio";
import {
  DiscoverySettings,
  Topics,
  lenses,
  signal,
  useDiscovery,
} from "./DiscoveryLab";
import {
  SearchLibrary,
  HomeShelves,
  homeSections,
  SectionOptions,
} from "./LibrarySearch";
import { rankClips } from "./discovery";
import { lazy, Suspense } from "react";
const Backup = lazy(() => import("./Backup"));
import { useTabDrag } from "./tabDrag";
import { feedScroller, feedY, installedFeed } from "./feedScroll";
import {
  Compass,
  Music2,
  Telescope,
  Mountain,
  ChefHat,
  Gamepad2,
  Bike,
} from "lucide-react";
import { clearPublicImages } from "./session";
import { Following, GuestImport, hasGuestData, personalize } from "./guestHome";
import { isGuest } from "./guest";
import { AccountCheck } from "./AccountCheck";
import { Channels, PlaylistPlay, sourceId } from "./Collections";
import { profilePrefix, unclaimed, importPrevious } from "./profileStorage";
import { Inbox } from "./Inbox";
import { EditPlaylist, NewPlaylist } from "./Playlists";
import { clock as formatTime } from "./chapters";
import { retitle } from "./navigation";
import { MixShelf, MixTools, MixTracks } from "./Mix";
import { mixSeed, sections } from "./browser";
import { RecentFeeds } from "./RecentFeeds";
import { freshRecommendations, balanceHome } from "./refresh";
import { HomeRows, mergeRows, useHomeHeader } from "./HomeRows";
import { CompareFeeds, refreshHome } from "./CompareFeeds";
import { Save } from "./Save";
import { usePreviewTarget } from "./FeedPlayback";
import {
  begin,
  attachHistory,
  isSearchKey,
  cache,
  filters,
  keyFor,
  navigate,
  pop,
  restored,
  scrolls,
  rememberScroll,
  saveFeeds,
  saveVisits,
  clearNavigation,
  type Route,
} from "./navigation";
import { Skeletons } from "./Skeletons";
import {
  useEdgeBack,
  returnToCard,
  captureFeed,
  restoreStrips,
  restoreAnchor,
  clearPreviews,
} from "./motion";
import {
  releases,
  sharesPerformance,
  setPerformanceSharing,
} from "./performance";
import {
  warmFormats,
  useFeedPreparation,
  clearPrepared,
  limitedPreload,
  canPrepare,
  clipLookahead,
  shortStep,
  canLoadAhead,
} from "./playback";
import { reportError, reportingEnabled, setReporting } from "./diagnostics";
import { clearLogos } from "./logos";
import { clearThumbnails } from "./thumbnails";
import { useUpdates } from "./updates";
import { SettingsSheet } from "./SettingsSheet";
import { snapshot, saveSnapshot, clearSnapshots } from "./session";
import {
  PersonalLibrary,
  FilterOptions,
  localFilters,
  allowed,
} from "./Personal";
import { usePasteVideo } from "./PasteVideo";
import { Queue } from "./Queue";
import { LockPlayback, incoming, useAppearance } from "./Preferences";
import { markRead, useSubscriptions } from "./Subscriptions";
import { SearchBox } from "./Search";
import { ListVideo, ListPlus, ListStart } from "lucide-react";
import { useProfile } from "./account";
import { Shorts, sequence } from "./Shorts";
import { Pull } from "./Pull";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  House,
  Clapperboard,
  History,
  GalleryVerticalEnd,
  ChevronLeft,
  Search,
  X,
  Settings,
  RotateCw,
  FolderInput,
  Bookmark,
  BookmarkCheck,
  Share2,
  UserRound,
  Clock3,
  ThumbsUp,
  ChevronRight,
  Trash2,
  ArrowUpLeft,
} from "lucide-react";
import {
  browse,
  feedback,
  historyRemoval,
  accepted,
  searchTypes,
  toggleFilter,
  cancelFeed,
  type Client,
  type Page,
  type Video,
} from "./browser";
import {
  Avatar,
  Card,
  Context,
  progress,
  read,
  Sheet,
  store,
  SkipPreferences,
  Thumbnail,
} from "./library";
import { Player } from "./Player";
import { defaults, type Rules, type SkipMode } from "./sponsor";
import { HistoryTile, ContinueWatching } from "./ContinueWatching";
import { type Branding } from "./branding";
const tabs = {
  Home: House,
  Shorts: Clapperboard,
  Subscriptions: GalleryVerticalEnd,
  History,
  You: UserRound,
};
function Profile({
  open,
  start,
}: {
  start: (rows: Video[]) => void;
  open: (tab: string, arg?: string, title?: string, selection?: string) => void;
}) {
  const { user, saved } = useContext(Context);
  const guest = isGuest(user);
  const profile = useProfile(user);
  const [section, select] = useState("All");
  const [history, show] = useState<Video[]>([]);
  useEffect(() => {
    let active = true;
    if (guest) {
      show(read<Video[]>("history", []));
      return;
    }
    void browse(user, "History", "")
      .then((page) => {
        if (active) show(page.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);
  return (
    <section className="list profile">
      <div className="identity">
        <Avatar name={profile?.name || "You"} url={profile?.url} />
        <div>
          <h1>{guest ? tr("Guest") : profile?.name || tr("Your library")}</h1>
          <small>
            {guest
              ? tr("Only on this device")
              : profile?.handle || tr("Connected to YouTube")}
          </small>
        </div>
      </div>
      {profile?.handle?.startsWith("@") && (
        <a
          className="channelLink"
          href={
            "https://www.youtube.com/" +
            encodeURIComponent(profile.handle).replace("%40", "@")
          }
          target="_blank"
          rel="noreferrer"
        >
          {tr("View channel on YouTube")}
        </a>
      )}
      {guest && <Following open={open} />}
      <PodcastLibrary start={start} />
      <ContinueWatching history={history} />
      <button className="historyTitle" onClick={() => open("History")}>
        {tr("History ")}
        <ChevronRight />
      </button>
      <div className="historyStrip">
        {history.slice(0, 12).map((v) => (
          <HistoryTile key={v.id} v={v} />
        ))}
      </div>
      <h2>{tr("Library")}</h2>
      {!guest && (
        <div className="libraryTabs">
          {["All", "YouTube", "On device"].map((x) => (
            <button
              key={x}
              aria-pressed={section === x}
              onClick={() => select(x)}
            >
              {tr(x)}
            </button>
          ))}
        </div>
      )}
      {section !== "YouTube" && <MixShelf open={open} />}
      {(
        [
          ["Watch later", Clock3],
          ["Playlists", ListVideo],
          ["Liked", ThumbsUp],
          ["Saved", Bookmark],
        ] as const
      )
        .filter(([name]) =>
          guest
            ? name === "Saved"
            : section === "All" ||
              (section === "On device") === (name === "Saved"),
        )
        .map(([name, Icon]) => (
          <button key={name} onClick={() => open(name)}>
            <Icon />
            {tr(name === "Liked" ? "Liked videos" : name)}
            {name === "Saved" && (
              <small>
                {tr("On this device · ")}
                {saved.length}
              </small>
            )}
            <ChevronRight />
          </button>
        ))}
      {section !== "YouTube" && (
        <PersonalLibrary history={history} start={start} />
      )}
      {section !== "YouTube" && !!saved.length && (
        <>
          <h2>{tr("Recently saved")}</h2>
          <div className="grid">
            {saved.slice(0, 6).map((v) => (
              <Card key={v.id} video={v} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
function viewCount(v: Video) {
  const match = v.stats.match(/([\d,]+(?:\.\d+)?)\s*([KMB]?)\s*views?/i);
  if (!match) return -1;
  return (
    Number(match[1].replaceAll(",", "")) *
    1000 ** " KMB".indexOf(match[2].toUpperCase() || " ")
  );
}
function Feed({
  settings,
  sectionsHome,
  route,
  user,
  open,
  saved,
  previews,
  mobile,
  localRank,
  balance,
  hidden,
  rulesLocal,
  changeLocal,
  rename,
  startList,
  queueMix,
  covered,
  refresh,
}: {
  route: Route;
  user: Client;
  open: (tab: string, arg?: string, title?: string, selection?: string) => void;
  saved: Video[];
  hidden: Set<string>;
  settings: boolean;
  sectionsHome: string[];
  changeLocal: (n: ReturnType<typeof localFilters>) => void;
  rulesLocal: ReturnType<typeof localFilters>;
  rename: (name: string) => void;
  queueMix: (items: Video[], first: boolean) => void;
  startList: (items: Video[], time?: number) => boolean;
  previews: boolean;
  mobile: boolean;
  localRank: boolean;
  balance: number;
  covered: boolean;
  refresh: number;
}) {
  const { play } = useContext(Context);
  const [compactMix, compact] = useState(
    () => route.tab === "Mix" && read<boolean>("compactMix", false),
  );
  const [shortMode, pickShortMode] = useState("Home");
  const { tab, arg } = route,
    key = keyFor(route);
  const guest = isGuest(user);
  const localHistory = guest && tab === "History";
  const local = tab === "Saved" || localHistory;
  const channel = tab === "Channel";
  const section = route.selection || "Featured";
  const [query, search] = useState("");
  const [selectedSource, selectSource] = useState("");
  const [languageFilter, languagePick] = useState("");
  const [topicWord, setTopicWord] = useState("");
  const [sort, order] = useState(() =>
    channel
      ? read<Record<string, string>>("channelOrder", {})[arg] || "Default"
      : "Default",
  );
  const needle = query.trim().toLowerCase();
  const channelKey = "Channel/" + arg;
  useHomeHeader(tab === "Home");
  const [page, set] = useState(() => cache.get(key));
  const subs = useSubscriptions(
    tab === "Subscriptions" ? page?.items : undefined,
    selectedSource,
  );
  const refreshSaved = useRef(
    !!page &&
      (channel || tab === "Subscriptions" || tab === "Home") &&
      !route.selection &&
      !page.token &&
      !page.client,
  );
  useEffect(() => {
    if (
      selectedSource &&
      page &&
      !page.items.some((v) => sourceId(v) === selectedSource)
    )
      selectSource("");
  }, [page, selectedSource]);

  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [generation, renew] = useState(0);
  const [unchanged, same] = useState(false);
  const [manual, pause] = useState(false);
  const home = tab === "Home" && !route.selection;
  const [archive, archiveFeeds] = useState<Page[]>([]);
  const [selectedFilter, choose] = useState(() => filters.get(key) || "All");
  const filter =
    (selectedFilter === "New to feed" && (!home || !archive.length)) ||
    (!localRank && lenses.includes(selectedFilter)) ||
    (selectedFilter === "Mixes" &&
      (rulesLocal.mixes || !page?.layout?.some((r) => r.kind === "mix"))) ||
    (selectedFilter === "Community" &&
      !page?.layout?.some((r) => r.kind === "post"))
      ? "All"
      : selectedFilter;
  const freshView = filter === "New to feed";
  const checkFresh = filter === "All" || freshView;
  const ranked =
    localRank && tab === "Home" && !route.selection && lenses.includes(filter);
  useEffect(() => {
    filters.set(key, filter === "New to feed" ? "All" : filter);
    saveVisits();
  }, [filter, key]);
  const preview = usePreviewTarget(previews, page, filter);
  const end = useRef<HTMLButtonElement>(null);
  const current = useRef(0);
  const loading = useRef(false);
  const refreshingQuietly = useRef(false);
  const [foreground, show] = useState(!document.hidden);
  const visible = foreground && !covered;
  const [terms, recent] = useState(() => read<string[]>("search", []));
  const searching = tab === "Search" && !arg;
  const remote = !local && !searching && tab !== "You";
  const [pendingHome, stage] = useState<Page>();

  const destination = useDestinations(
    user,
    home && !guest && visible && (filter === "Live" || filter === "Rediscover"),
  );
  const { rank, why } = useDiscovery(
    page,
    visible && !settings,
    localRank && home,
    balance,
    filter,
    generation,
  );
  const [previousHome, rememberHome] = useState(new Set<string>());
  function commitHome(next: Page) {
    if (
      page?.items.length &&
      JSON.stringify(page.layout) !== JSON.stringify(next.layout)
    ) {
      archiveFeeds((old) =>
        [page, ...old.filter((p) => p !== next && p !== page)].slice(0, 3),
      );
    }
    rememberHome(new Set(page?.items.map((v) => v.id)));
    stage(undefined);
    renew((n) => n + 1);
    pause(false);
    saveSnapshot("home", next.items.slice(0, 16));
    cache.set(key, next);
    saveFeeds();
    set(next);
  }
  async function load(prev?: Page, background = false) {
    if (document.hidden || !remote) return;
    if (loading.current && (background || prev || !refreshingQuietly.current))
      return;
    const staged =
      home &&
      pendingHome &&
      !background &&
      !prev &&
      checkFresh &&
      Date.now() - (pendingHome.fetchedAt ?? 0) < 15 * 60000
        ? pendingHome
        : undefined;
    if (home && pendingHome && !background && !prev && checkFresh)
      stage(undefined);
    refreshingQuietly.current = background;
    const seq = ++current.current;
    loading.current = true;
    if (!background) wait(true);
    fail(false);
    same(false);
    try {
      const topic =
        tab === "Home" && route.selection
          ? cache
              .get("Home/")
              ?.topics?.find(([name]) => name === route.selection)
          : undefined;
      if (tab === "Home" && route.selection && !topic) throw Error();
      let base = channel ? cache.get(channelKey) : undefined;
      if (
        channel &&
        route.selection &&
        !prev &&
        (!base || (page && !base.channelInfo?.params[section]))
      ) {
        base = await browse(user, tab, arg);
        if (seq !== current.current) return;
        cache.set(channelKey, base);
      }
      const params = base?.channelInfo?.params[section];
      let next =
        staged ??
        (channel && route.selection && !params && base && !prev
          ? { ...base }
          : home && page && !prev
            ? await refreshHome(user, () => seq === current.current)
            : await browse(
                user,
                tab,
                arg,
                prev?.token || topic?.[1],
                channel ? params : route.selection,
                prev?.client ??
                  (topic ? cache.get("Home/")?.client : undefined),
              ));
      if (!staged && guest && home && !prev && seq === current.current)
        await personalize(user, next, () => seq === current.current);
      if (channel) {
        const owner = base?.channelInfo || next.channelInfo;
        for (const v of next.items) {
          if (params && section === "Shorts") v.short = true;
          if (!v.by && (!v.channel || v.channel === arg)) {
            v.by = owner?.name || route.title;
            v.channel = arg;
          }
          if (v.channel === arg && !v.avatar) v.avatar = owner?.picture;
        }
      }
      if (home && mobile && page && !prev && !background && checkFresh)
        next = await freshRecommendations(
          user,
          page,
          next,
          () => seq === current.current,
          (v) =>
            !hidden.has(v.id) &&
            !hidden.has(v.channel) &&
            allowed(v, rulesLocal),
          read("freshPull", false) &&
            !read("economy", false) &&
            !(navigator as Navigator & { connection?: { saveData?: boolean } })
              .connection?.saveData,
          progress,
        );
      if (prev) {
        next.links = [
          ...new Map(
            [...(prev.links || []), ...(next.links || [])].map((l) => [
              l.id,
              l,
            ]),
          ).values(),
        ];
        next.editable = prev.editable;
        next.canDelete = prev.canDelete;
        next.canReorder = prev.canReorder;
        next.topics = prev.topics;
        next.channelInfo = prev.channelInfo;
      }
      if (seq !== current.current) return;
      if (next.layout) {
        const previousRows =
          prev?.layout ??
          prev?.items.map((v) =>
            v.short
              ? { kind: "shorts" as const, ids: [v.id] }
              : { kind: "video" as const, id: v.id },
          );
        next.layout = mergeRows([...(previousRows || []), ...next.layout]);
        if (prev) {
          next.fetchedAt = prev.fetchedAt ?? next.fetchedAt;
          const boundary = previousRows?.length || 0;
          next.breaks =
            boundary && boundary < next.layout.length
              ? [...(prev.breaks || []), boundary]
              : prev.breaks;
        }
      }
      if (!prev && home) {
        if (
          !next.layout?.length &&
          (page?.items.length || page?.layout?.length)
        )
          throw Error();
        if (mobile && checkFresh) balanceHome(next, page, progress, user);
        const unchanged =
          !!page && JSON.stringify(page.layout) === JSON.stringify(next.layout);
        if (
          background &&
          (feedY() > 1 ||
            document.querySelector("dialog[open],.feedPlayback.ready") ||
            filter !== "All")
        ) {
          if (!unchanged) stage(next);
          return;
        }
        same(!background && unchanged);
        commitHome(next);
        return;
      }
      const unique = new Map(prev?.items.map((c) => [c.id, c]));
      next.items.forEach((c) => {
        if (!unique.has(c.id)) unique.set(c.id, c);
      });
      pause(
        unique.size === (prev?.items.length || 0) &&
          next.links?.length === (prev?.links?.length || 0),
      );
      if (prev && restored.has(prev)) restored.delete(prev);
      if (next.token === prev?.token) next.token = "";
      next.items = [...unique.values()];
      if (prev) {
        next.shelf = prev.shelf;
        if (home && next.items.length > prev.items.length)
          next.recommendationBreaks = [
            ...(prev.recommendationBreaks || []),
            prev.items.length,
          ];
      }
      if (!prev) renew((n) => n + 1);
      if (
        !prev &&
        tab === "Search" &&
        next.items[0] &&
        retainedTerms().has(arg)
      ) {
        const found = next.items.slice(0, 3);
        const sources = read<Record<string, string>>("discoverySources", {});
        const retained = retainedTerms();
        const results = [
          ...found,
          ...read<Video[]>("foundVideos", []).filter(
            (v) => !found.some((x) => x.id === v.id),
          ),
        ]
          .filter(
            (v) =>
              found.includes(v) ||
              !sources[v.id] ||
              retained.has(sources[v.id]),
          )
          .slice(0, 15);
        store("foundVideos", results);
        store(
          "discoverySources",
          Object.fromEntries(
            results.map((v) => [v.id, found.includes(v) ? arg : sources[v.id]]),
          ),
        );
        const prior = read<[string, string][]>("searchPreviews", []);
        store(
          "searchPreviews",
          [
            [arg, next.items[0].id],
            ...prior.filter(
              ([q]) =>
                retained.has(q) &&
                q.toLocaleLowerCase() !== arg.toLocaleLowerCase(),
            ),
          ].slice(0, 12),
        );
      }

      cache.set(key, next);
      saveFeeds();
      set(next);
    } catch {
      if (seq === current.current) {
        reportError(tab === "Mix" ? "mix_load" : "feed");
        if (!background) fail(true);
      }
    } finally {
      if (seq === current.current) {
        loading.current = false;
        wait(false);
      }
    }
  }
  useLayoutEffect(() => {
    const stop = () => {
      current.current++;
      loading.current = false;
      cancelFeed();
    };
    const visibility = () => {
      show(!document.hidden);
      if (document.hidden) {
        stop();
        wait(false);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    restoreStrips(route);
    return () => {
      // At teardown the shorter destination can already have clamped scrollY.
      saveVisits();
      stop();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  // Shorts cover the feed without replacing it. Keep the original position
  // even if WebKit moves the viewport when the history entry changes.
  useLayoutEffect(() => {
    if (covered) return;
    const scroller = feedScroller();
    const y = scrolls.get(key) || 0;
    scroller.scrollTo(0, y);
    const stop = restoreAnchor(key, y);
    const track = () => rememberScroll(key);
    scroller.addEventListener("scroll", track, { passive: true });
    return () => {
      stop?.();
      scroller.removeEventListener("scroll", track);
    };
  }, [covered, key]);
  const lastAttempt = useRef(0);
  useEffect(() => {
    if (
      !refreshSaved.current ||
      !visible ||
      !navigator.onLine ||
      loading.current ||
      feedY() > 1 ||
      filter !== "All"
    )
      return;
    refreshSaved.current = false;
    lastAttempt.current = Date.now();
    void load(undefined, true);
  }, [visible]);
  useEffect(() => {
    if (!visible || !home || !page || pendingHome || busy || error) return;
    const age = 15 * 60 * 1000;
    function check() {
      const now = Date.now();
      if (
        now - Math.max(page?.fetchedAt || 0, lastAttempt.current) < age ||
        loading.current ||
        document.hidden ||
        !navigator.onLine ||
        document.querySelector("dialog[open]")
      )
        return;
      lastAttempt.current = now;
      void load(undefined, true);
    }
    check();
    const timer = setInterval(check, 60000);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", check);
    };
  }, [visible, home, page, pendingHome, busy, error, filter]);
  const [pages, scan] = useState(0);
  useEffect(() => {
    if (!pages || !visible || busy || loading.current) return;
    if (error || !page?.token || !channel || !needle) {
      scan(0);
      return;
    }
    scan(pages - 1);
    void load(page);
  }, [pages, visible, busy, error, page, needle, channel]);
  const previous = useRef(refresh);
  useEffect(() => {
    if (previous.current !== refresh) {
      previous.current = refresh;
      if (!freshView) choose("All");
      void load();
      return;
    }
    if (!visible || !remote || error || busy || loading.current) return;
    if (!page) {
      void load();
      return;
    }
    if (
      (!page.token && !restored.has(page)) ||
      !end.current ||
      manual ||
      !!needle ||
      !!selectedSource ||
      filter !== "All"
    )
      return;
    let active = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (active && entry.isIntersecting) void load(page);
      },
      {
        root: end.current.closest(".installedFeed"),
        rootMargin:
          home && canLoadAhead()
            ? "0px 0px " + Math.round(innerHeight * 1.25) + "px 0px"
            : "0px",
      },
    );
    observer.observe(end.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [
    page,
    refresh,
    visible,
    manual,
    needle,
    selectedSource,
    filter,
    busy,
    error,
  ]);
  if (searching) {
    const previews = read<[string, string][]>("searchPreviews", []);
    function forget(remove: string[]) {
      const keep = terms.filter((t) => !remove.includes(t));
      recent(keep);
      store("search", keep);
      store(
        "searchPreviews",
        previews.filter(([q]) => keep.includes(q)),
      );
      const sources = read<Record<string, string>>("discoverySources", {});
      const results = read<Video[]>("foundVideos", []).filter((v) =>
        keep.includes(sources[v.id]),
      );
      store("foundVideos", results);
      store(
        "discoverySources",
        Object.fromEntries(results.map((v) => [v.id, sources[v.id]])),
      );
      for (const k of cache.keys()) if (isSearchKey(k)) cache.delete(k);
      saveVisits();
      saveFeeds();
      window.dispatchEvent(new Event("itube-search-change"));
    }
    return (
      <section className="recent">
        <SearchControls terms={terms} forget={forget} />
        <div>
          <SearchLibrary />
          <SearchPins
            query=""
            run={(q, selection) => {
              cache.delete(
                keyFor({ tab: "Search", title: "Search", arg: q, selection }),
              );
              open("Search", q, "Search", selection);
            }}
          />
        </div>
        {terms.map((t) => {
          const id = previews.find(([q]) => q === t)?.[1];
          return (
            <div key={t}>
              <button onClick={() => open("Search", t)}>
                <History />
                <strong>{t}</strong>
                {id && <Thumbnail id={id} />}
              </button>
              <button
                aria-label={"Edit " + t}
                onClick={() => {
                  const input =
                    document.querySelector<HTMLInputElement>('input[name="q"]');
                  if (input) {
                    Object.getOwnPropertyDescriptor(
                      HTMLInputElement.prototype,
                      "value",
                    )!.set!.call(input, t);
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                    input.focus();
                  }
                }}
              >
                <ArrowUpLeft />
              </button>
              <button
                aria-label={"Remove search " + t}
                onClick={() => forget([t])}
              >
                ×
              </button>
            </div>
          );
        })}
        {terms.length ? (
          <button onClick={() => forget(terms)}>
            {tr("Clear recent searches")}
          </button>
        ) : (
          <p className="empty">{tr("Search for a video or channel")}</p>
        )}
      </section>
    );
  }
  if (tab === "You") return <Profile open={open} start={startList} />;
  const sourceRows =
    ranked && filter === "Rediscover"
      ? guest
        ? (page?.items || []).filter((v) =>
            read<{ id: string }[]>("following", []).some(
              (c) => c.id === v.channel,
            ),
          )
        : destination.rows
      : localHistory
        ? read<Video[]>("history", [])
        : local
          ? saved
          : subs?.filtered ||
            page?.items ||
            (tab === "Home" ? snapshot("home") : []);
  const filteredRows =
    tab === "Home" || tab === "Subscriptions"
      ? sourceRows.filter((v) => allowed(v, rulesLocal))
      : sourceRows;
  const applyHomeChoices = home && filter === "All";
  const eligible = applyHomeChoices
    ? filteredRows.filter(
        (v) => !((rulesLocal.shorts && v.short) || (rulesLocal.live && v.live)),
      )
    : filteredRows;
  const freshRows =
    applyHomeChoices && rulesLocal.repeats
      ? eligible.filter((v) => !previousHome.has(v.id))
      : eligible;
  const raw = freshRows.length ? freshRows : eligible;
  const albumTitle =
    tab === "Mix" && route.title === "Mix" && page?.items[0]
      ? page.items[0].title
      : route.title || tab;
  const seed = tab === "Mix" ? mixSeed(arg, route.selection) : undefined;
  const explore =
    guest && home && !page?.layout?.length && !busy && !error && !!page;
  const titleGroups = new Map<string, number>();
  if (home && !page?.topics?.length)
    for (const v of raw.slice(0, 60))
      if (!hidden.has(v.id) && !hidden.has(v.channel))
        for (const t of titleTopics(v))
          titleGroups.set(t, (titleGroups.get(t) || 0) + 1);
  const dynamic = [...titleGroups]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([t]) => t);
  const activeTopic =
    home && filter === "All" && dynamic.includes(topicWord) ? topicWord : "";
  const known = new Set(
    filter !== "Discover"
      ? []
      : [
          ...snapshot("resume"),
          ...(cache.get("History/")?.items ?? []),
          ...read<Video[]>("history", []),
          ...saved,
        ]
          .map((v) => v.channel || v.by)
          .filter(Boolean),
  );
  if (home && filter === "Discover" && localRank) {
    for (const entry of read<{
      events: { channel: string; opened?: boolean }[];
    }>("discoveryModel", { events: [] }).events)
      if (entry.opened) known.add(entry.channel);
  }
  const items =
    tab === "Home"
      ? rank(
          raw.filter(
            (v) =>
              !hidden.has(v.id) &&
              !hidden.has(v.channel) &&
              (!activeTopic || titleTopics(v).includes(activeTopic)) &&
              (filter !== "Discover" ||
                (!v.short &&
                  !progress(v) &&
                  !!(v.channel || v.by) &&
                  !known.has(v.channel || v.by) &&
                  !known.has(v.channel || v.by?.trim().toLowerCase()))),
          ),
        )
      : tab === "Search"
        ? raw.filter((v) => languageMatch(v, languageFilter))
        : selectedSource
          ? raw.filter((v) => sourceId(v) === selectedSource)
          : needle
            ? raw.filter((v) =>
                (v.title + " " + v.by).toLowerCase().includes(needle),
              )
            : raw;
  const collaborators = new Map<string, string>();
  if (channel)
    for (const v of items) {
      if (v.collaborators?.some((c) => c.id === arg))
        for (const c of v.collaborators)
          if (c.id !== arg) collaborators.set(c.id, c.title);
    }
  const info = channel
    ? cache.get(channelKey)?.channelInfo || page?.channelInfo
    : undefined;
  const destinations =
    channel && section !== "Playlists" && section !== "Podcasts"
      ? []
      : page?.links?.filter((l) => l.title.toLowerCase().includes(needle));
  const mixes = destinations?.filter((l) => l.tab === "Mix");
  const links = destinations?.filter((l) => l.tab !== "Mix");
  const shelf =
    tab === "Home" &&
    !route.selection &&
    !!page &&
    (filter === "All" || filter === "Shorts");
  const clips = shelf ? items.filter((v) => v.short) : [];
  const onlyShorts = shelf && filter === "Shorts";
  const extraRows = home && ["Community", "Mixes"].includes(filter);
  const structured = extraRows
    ? page?.layout?.filter(
        (r) => r.kind === (filter === "Mixes" ? "mix" : "post"),
      )
    : channel && section === "Community"
      ? page?.layout?.filter((r) => r.kind === "post")
      : tab === "Home" && filter === "All" && !activeTopic
        ? page?.layout
        : undefined;
  const channelItems = channel
    ? items.filter(
        (v) =>
          section === "Featured" ||
          (section === "Videos" && !v.live && !v.short) ||
          (section === "Live" && (v.live || !!info?.params.Live)) ||
          (section === "Shorts" && v.short),
      )
    : items;
  const liveRows =
    home && filter === "Live"
      ? [
          ...new Map(
            [...destination.rows, ...items]
              .filter(
                (v) =>
                  !hidden.has(v.id) &&
                  !hidden.has(v.channel) &&
                  allowed(v, rulesLocal),
              )
              .map((v) => [v.id, v]),
          ).values(),
        ]
      : channelItems;
  const earlierIds = freshView
    ? new Set(
        archive.flatMap((p) =>
          p.items
            .filter((v) => !v.short && !v.live && !v.upcoming)
            .map((v) => v.id),
        ),
      )
    : undefined;
  const list = (shelf ? items.filter((v) => !v.short) : liveRows).filter((v) =>
    earlierIds
      ? !v.short && !v.live && !v.upcoming && !earlierIds.has(v.id)
      : filter === "Discover" ||
        ranked ||
        filter === "All" ||
        (filter === "Shorts"
          ? v.short
          : filter === "Live"
            ? v.live || !!v.upcoming
            : filter === "Unwatched"
              ? !progress(v)
              : progress(v) > 0 && progress(v) < 98),
  );
  const popular =
    channel && section === "Featured" && !needle
      ? list
          .filter(
            (v) => !v.short && !v.live && !v.upcoming && viewCount(v) >= 0,
          )
          .sort((a, b) => viewCount(b) - viewCount(a))
          .slice(0, 8)
      : [];
  if (channel && (sort === "Newest" || sort === "Oldest")) {
    const direction = sort === "Newest" ? 1 : -1;
    list.sort((a, b) => {
      const x = age(a.stats),
        y = age(b.stats);
      return x === undefined
        ? +(y !== undefined)
        : y === undefined
          ? -1
          : direction * (x - y);
    });
  }
  if (channel && sort === "Reverse") list.reverse();
  if (channel && sort === "Views")
    list.sort((a, b) => viewCount(b) - viewCount(a));
  return (
    <>
      {channel && (
        <>
          <section className="channelHero">
            {info?.banner && (
              <img
                className="channelBanner"
                key={info.banner}
                onError={(e) => (e.currentTarget.hidden = true)}
                alt=""
                src={info.banner}
                referrerPolicy="no-referrer"
              />
            )}
            <div>
              <Avatar
                name={info?.name || route.title}
                url={
                  info?.picture || items.find((v) => v.channel === arg)?.avatar
                }
              />
              <div>
                <h1>{info?.name || route.title}</h1>
                {info?.handle && <small>{info.handle} </small>}
                {info?.subscribers && <small>{info.subscribers}</small>}
                {info?.uploads && <small> · {info.uploads}</small>}
              </div>
            </div>
            {info?.description && (
              <details>
                <summary>{tr("About this channel")}</summary>
                <p dir="auto">{info.description}</p>
              </details>
            )}
            <ChannelTools
              id={arg}
              name={info?.name || route.title || arg}
              muted={rulesLocal.muted.some((c) => c.id === arg)}
              mute={(on) =>
                changeLocal({
                  ...rulesLocal,
                  muted: on
                    ? [
                        ...rulesLocal.muted,
                        { id: arg, name: info?.name || route.title || arg },
                      ]
                    : rulesLocal.muted.filter((c) => c.id !== arg),
                })
              }
            />
            {collaborators.size > 0 && (
              <details>
                <summary>{tr("Collaborators")}</summary>
                <div className="chips">
                  {[...collaborators].map(([id, title]) => (
                    <button key={id} onClick={() => open("Channel", id, title)}>
                      {title}
                    </button>
                  ))}
                </div>
              </details>
            )}
            {info?.related?.length ? (
              <details>
                <summary>{tr("Related channels")}</summary>
                <div className="chips">
                  {info.related.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => open("Channel", c.id, c.title)}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              </details>
            ) : null}
          </section>
          {popular.length >= 3 && (
            <section className="resumeShelf">
              <h2>{tr("Popular uploads")}</h2>
              <div className="historyStrip">
                {popular.map((v) => (
                  <HistoryTile key={v.id} v={v} />
                ))}
              </div>
            </section>
          )}
          <div
            className="chips channelTabs"
            role="group"
            aria-label={tr("Channel sections")}
          >
            {sections
              .filter(
                (s) =>
                  !["Community", "Podcasts"].includes(s) ||
                  !!info?.params[s] ||
                  (s === "Community" &&
                    page?.layout?.some((r) => r.kind === "post")),
              )
              .map((s) => (
                <button
                  key={s}
                  aria-pressed={section === s}
                  onClick={() => {
                    if (section !== s)
                      open(
                        "Channel",
                        arg,
                        route.title,
                        s === "Featured" ? undefined : s,
                      );
                  }}
                >
                  {tr(s)}
                </button>
              ))}
          </div>
        </>
      )}
      {channel &&
        ["Featured", "Videos"].includes(section) &&
        series(list).map(([key, rows]) => (
          <details key={key} className="lab">
            <summary>
              {tr("Episode series")} · {key.split(" · ").slice(1).join(" · ")} (
              {rows.length})
            </summary>
            <button onClick={() => startList(rows.map((r) => r.v))}>
              {tr("Play in order")}
            </button>
            {rows.map(({ v, n }) => (
              <button key={v.id} onClick={() => play(v)}>
                {n} · {v.title}
              </button>
            ))}
          </details>
        ))}
      {channel && needle && page?.token && (
        <button
          className="channelMore"
          disabled={busy && !pages}
          onClick={() => scan(pages ? 0 : 4)}
        >
          {pages ? tr("Stop searching") : tr("Search next 4 pages")}
        </button>
      )}
      {tab === "Subscriptions" && (
        <>
          {subs?.controls}
          <SubscriptionStudio items={items} start={startList} />
          <Channels
            items={page?.items || []}
            selection={selectedSource}
            select={(value) => {
              selectSource(value);
              choose("All");
              feedScroller().scrollTo(0, 0);
            }}
          />
          <h2 className="latest">{tr("Latest uploads")}</h2>
        </>
      )}
      {tab === "History" && !needle && filter === "All" && (
        <ContinueWatching history={raw} />
      )}
      {explore && (
        <section className="guestExplore">
          <h2>
            <Compass />
            {tr(" Explore")}
          </h2>
          <button className="guestSearch" onClick={() => open("Search")}>
            <Search size={20} />
            {tr("Search YouTube")}
          </button>
          <div>
            {(
              [
                ["Music", "Live music sessions", Music2],
                ["Science", "Space and science", Telescope],
                ["Travel", "Travel documentaries", Mountain],
                ["Cooking", "Cooking recipes", ChefHat],
                ["Gaming", "Gaming highlights", Gamepad2],
                ["Sport", "Sport highlights", Bike],
              ] as const
            ).map(([label, term, Icon]) => (
              <button key={label} onClick={() => open("Search", term)}>
                <Icon />
                {tr(label)}
              </button>
            ))}
          </div>
          <small>
            {tr(
              "Pick a topic to search public videos. Sign in for personal recommendations.",
            )}
          </small>
          <ContinueWatching history={read<Video[]>("history", [])} />
        </section>
      )}
      {!explore && ["Home", "Subscriptions"].includes(tab) && (
        <div className="chips" data-staged-home={pendingHome ? "" : undefined}>
          {tab === "Home" && route.selection && (
            <button aria-pressed onClick={() => open("Home")}>
              {route.selection} ×
            </button>
          )}
          {tab === "Home" &&
            !route.selection &&
            page?.topics?.map(([title]) => (
              <button
                key={title}
                onClick={() => open("Home", "", "Home", title)}
              >
                {title}
              </button>
            ))}
          {[
            "All",
            ...(localRank && home ? lenses : []),
            ...(home && archive.length ? ["New to feed"] : []),
            ...(home ? ["Discover"] : []),
            "Shorts",
            "Unwatched",
            "In progress",
            "Live",
            ...(home && page?.layout?.some((r) => r.kind === "post")
              ? ["Community"]
              : []),
            ...(home &&
            !rulesLocal.mixes &&
            page?.layout?.some((r) => r.kind === "mix")
              ? ["Mixes"]
              : []),
          ].map((x) => (
            <button
              key={x}
              aria-pressed={!activeTopic && !route.selection && x === filter}
              onClick={() => {
                if (route.selection && x === "All") {
                  open("Home");
                  return;
                }
                setTopicWord("");
                choose(x);
                feedScroller().scrollTo(0, 0);
              }}
            >
              {tr(x)}
            </button>
          ))}
          {!["Live", "Shorts", "Community", "Mixes"].includes(filter) && (
            <BreakPlanner items={list} start={startList} />
          )}
          {home && page && archive.length > 0 && (
            <RecentFeeds
              current={page}
              archive={archive}
              busy={busy}
              visible={(v) =>
                !(rulesLocal.shorts && v.short) &&
                !(rulesLocal.live && v.live) &&
                !hidden.has(v.id) &&
                !hidden.has(v.channel) &&
                allowed(v, rulesLocal)
              }
              clear={() => {
                archiveFeeds([]);
                if (freshView) choose("All");
              }}
              restore={(p) => {
                if (loading.current) return;
                choose("All");
                setTopicWord("");
                same(false);
                fail(false);
                lastAttempt.current = Date.now();
                commitHome(p);
                rememberHome(new Set());
                feedScroller().scrollTo(0, 0);
              }}
            />
          )}
          {dynamic.map((t) => (
            <button
              key={"topic" + t}
              aria-pressed={t === activeTopic}
              onClick={() => {
                choose("All");
                setTopicWord(activeTopic === t ? "" : t);
                feedScroller().scrollTo(0, 0);
              }}
            >
              #{t}
            </button>
          ))}
        </div>
      )}
      {freshView && (
        <small className="discoverHint">
          {tr("Regular videos missing from all earlier feeds this visit.")} ·{" "}
          {list.length}
        </small>
      )}
      {home && filter === "Discover" && (
        <small className="discoverHint">
          {tr(
            "Unwatched videos from creators outside your recent history and saves.",
          )}
        </small>
      )}
      {onlyShorts && (
        <ShortFeeds mode={shortMode} set={pickShortMode} visible={visible} />
      )}
      {ranked && filter === "For you" && (
        <Topics key={generation} items={list} />
      )}
      {ranked && filter === "Rediscover" && (
        <p className="empty">
          {destination.loading ||
            "Uploads from channels outside your recent viewing on this device."}
        </p>
      )}
      {filter === "Live" && (
        <LiveGuide
          list={list}
          subscriptions={tab === "Subscriptions" ? items : destination.rows}
          loading={home ? destination.loading : ""}
        />
      )}
      {home &&
        !activeTopic &&
        filter === "All" &&
        page &&
        sectionsHome.length > 0 && (
          <HomeShelves
            active={visible && !busy && !settings && !error}
            key={sectionsHome.join("|")}
            sections={sectionsHome}
            items={items}
            hidden={hidden}
          />
        )}
      {tab === "Search" && (
        <div className="chips searchTypes">
          <select
            className="langFilter"
            aria-label={tr("Estimated language")}
            value={languageFilter}
            onChange={(e) => languagePick(e.target.value)}
          >
            <option value="">{tr("Any language")}</option>
            <option value="de">≈ Deutsch</option>
            <option value="en">≈ English</option>
          </select>
          <SearchLibrary initial={arg} results={items} />
          <SearchPins
            query={arg}
            selection={route.selection}
            results={page?.items}
            run={() => {}}
          />
          {[...searchTypes.keys()].map((x) => (
            <button
              key={x}
              aria-pressed={(route.selection || "All").split("|").includes(x)}
              onClick={() =>
                open("Search", arg, "Search", toggleFilter(route.selection, x))
              }
            >
              {tr(x)}
            </button>
          ))}
        </div>
      )}
      {tab === "Search" && (
        <LocalMatches
          query={arg}
          language={languageFilter}
          selection={route.selection}
          results={page?.items || []}
        />
      )}{" "}
      {(channel || tab === "History") && (
        <div className="libraryTools">
          <input
            type="search"
            aria-label={channel ? tr("Search channel") : tr("Search history")}
            value={query}
            onChange={(e) => {
              scan(0);
              search(e.target.value);
            }}
            placeholder={
              section === "Playlists"
                ? tr("Search loaded playlists")
                : tr("Search loaded videos")
            }
          />
          {channel && section !== "Playlists" && (
            <select
              aria-label={tr("Sort loaded videos")}
              value={sort}
              onChange={(e) => {
                const value = e.target.value;
                order(value);
                const orders = read<Record<string, string>>("channelOrder", {});
                delete orders[arg];
                store(
                  "channelOrder",
                  Object.fromEntries([
                    ...Object.entries(orders).slice(-99),
                    [arg, value],
                  ]),
                );
              }}
            >
              <option value="Default">{tr("YouTube order")}</option>
              {items.some((v) => age(v.stats) !== undefined) && (
                <>
                  <option value="Newest">{tr("Newest")}</option>
                  <option value="Oldest">{tr("Oldest")}</option>
                </>
              )}
              <option value="Reverse">{tr("Reverse order")}</option>
              <option value="Views">{tr("Most viewed")}</option>
            </select>
          )}
          {tab === "History" && (
            <button
              aria-pressed={filter === "In progress"}
              onClick={() => choose(filter === "All" ? "In progress" : "All")}
            >
              {tr("Unfinished")}
            </button>
          )}
        </div>
      )}
      {["Playlist", "Watch later", "Liked", "Mix"].includes(tab) &&
        !!page?.items.length && (
          <>
            {tab === "Playlist" && (
              <FollowShow id={arg} title={route.title} items={page.items} />
            )}
            <Album
              title={albumTitle}
              items={page.items}
              mix={tab === "Mix"}
            />
            {tab === "Mix" && (
              <MixTools
                start={startList}
                station={{
                  id: arg,
                  title: albumTitle,
                  seed,
                  cover: page.items[0].id,
                }}
                query={query}
                search={search}
                items={list}
                queue={queueMix}
                unwatched={filter === "Unwatched"}
                filter={() =>
                  choose(filter === "Unwatched" ? "All" : "Unwatched")
                }
                compact={compactMix}
                toggle={() => {
                  store("compactMix", !compactMix);
                  compact(!compactMix);
                }}
              />
            )}
            {(tab !== "Mix" || !!list.length) && (
              <PlaylistPlay
                tab={tab}
                id={arg}
                page={tab === "Mix" ? { ...page, items: list } : page}
                start={startList}
                loading={busy}
              />
            )}
          </>
        )}
      {tab === "Playlists" && (
        <NewPlaylist done={(id, title) => open("Playlist", id, title)} />
      )}
      {!guest && tab === "Playlist" && page && (
        <EditPlaylist
          id={arg}
          page={page}
          title={route.title}
          update={set}
          rename={rename}
          deleted={() => history.back()}
        />
      )}
      {[
        "History",
        "Playlist",
        "Watch later",
        "Liked",
        "Mix",
        "Saved",
        "Subscriptions",
      ].includes(tab) &&
        list.length > 0 && (
          <BatchStudio
            tab={tab}
            items={list}
            start={startList}
            playlist={tab === "Playlist" && page?.editable ? arg : undefined}
            remove={(ids) => {
              if (!page) return;
              if (tab === "History") {
                for (const id of ids) store("pos:" + id, null);
                saveSnapshot(
                  "resume",
                  snapshot("resume").filter((v) => !ids.has(v.id)),
                );
              }
              const next = {
                ...page,
                items: page.items.filter((v) => !ids.has(v.id)),
              };
              cache.set(key, next);
              set(next);
              saveFeeds();
            }}
          />
        )}
      {remote && <Pull busy={busy} refresh={() => load()} />}
      {unchanged && !onlyShorts && (
        <p role="status" className="feedNote">
          {tr("No new recommendations right now.")}
        </p>
      )}
      {!!mixes?.length && page && (
        <HomeRows
          mobile={false}
          page={{
            items: [],
            token: "",
            layout: mixes.map((l) => ({
              kind: "mix",
              id: l.id,
              title: l.title,
              by: l.summary || "",
              cover: l.seed,
            })),
          }}
          items={[]}
          visible={visible}
          open={open}
        />
      )}
      {!!links?.length && (
        <div className="destinations">
          {links.map((l) => (
            <button key={l.id} onClick={() => open(l.tab, l.id, l.title)}>
              {l.tab === "Channel" ? (
                <Avatar name={l.title} url={l.picture} />
              ) : (
                <ListVideo />
              )}
              <span>
                {l.title}
                <small>{[l.tab, l.summary].filter(Boolean).join(" · ")}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {channel &&
        section === "Featured" &&
        info?.featured &&
        list.some((v) => v.id === info.featured) && (
          <section className="channelTrailer">
            <h2>{tr("Featured video")}</h2>
            <Card video={list.find((v) => v.id === info.featured)!} />
          </section>
        )}
      {sourceRows.length > 0 && !raw.length && (
        <p className="empty">
          {tr("All loaded videos hidden by your feed filters.")}
        </p>
      )}
      <div className="grid" aria-busy={busy}>
        {onlyShorts && shortMode === "Home" && (
          <Shorts
            home={page!}
            key={generation}
            embedded={clips}
            visible={visible}
            expanded={onlyShorts}
          />
        )}
        {tab === "Mix" && compactMix ? (
          <MixTracks items={list} start={startList} />
        ) : channel && section === "Shorts" && page && list.length ? (
          <Shorts home={page} embedded={list} expanded visible={visible} />
        ) : structured && page ? (
          <HomeRows
            hideMixes={applyHomeChoices && rulesLocal.mixes}
            mobile={home && mobile && !extraRows}
            page={
              channel || extraRows
                ? { ...page, layout: structured, breaks: undefined }
                : page
            }
            items={items}
            open={open}
            visible={visible}
            preview={preview}
          />
        ) : (
          list
            .filter(
              (v) =>
                !channel || section !== "Featured" || v.id !== info?.featured,
            )
            .map((v, index, rows) => (
              <Card
                onStart={
                  tab === "Mix"
                    ? (selected, time) =>
                        startList([selected, ...rows.slice(index + 1)], time)
                    : undefined
                }
                key={v.id}
                video={v}
                reason={ranked ? why(v) : undefined}
                preview={preview === v.id && !v.live && !v.short}
              />
            ))
        )}
        {busy && !items.length && <Skeletons />}
      </div>
      {!busy &&
        !explore &&
        !error &&
        !destinations?.length &&
        !(sourceRows.length && !raw.length) &&
        !structured?.length &&
        !list.length &&
        !onlyShorts &&
        !clips.length && (
          <div className="empty">
            {localHistory
              ? tr("Videos you play as a guest appear here.")
              : local
                ? tr("Save videos from the ⋮ menu to find them here.")
                : freshView
                  ? tr(
                      "No new videos here. Try another refresh or return to All.",
                    )
                  : items.length || needle
                    ? tr("No matches in the videos loaded so far.")
                    : tr("No results found.")}
          </div>
        )}
      {error && (
        <p className="feedError" role="alert">
          {tab === "Mix"
            ? tr("Couldn’t load this Mix. Try again.")
            : guest
              ? tr("Couldn’t load public videos. Try searching or refresh.")
              : tr(
                  "Couldn’t load videos. Reload the page if your session expired.",
                )}
        </p>
      )}
      {error && seed && !page?.items.length && (
        <button
          className="more"
          onClick={() =>
            play({
              id: seed,
              title: route.title,
              by: "",
              channel: "",
              stats: "",
              duration: "",
              progress: 0,
            })
          }
        >
          {tr("Play starting video")}
        </button>
      )}
      {(error ||
        ((page?.token || (page && restored.has(page))) &&
          (!onlyShorts || clips.length > 0))) && (
        <button
          className="more"
          ref={end}
          disabled={busy}
          onClick={() => load(page)}
        >
          {busy ? (
            <span
              className="activity"
              role="status"
              aria-label={tr("Loading")}
            />
          ) : error ? (
            tr("Try again")
          ) : (
            tr("Load more")
          )}
        </button>
      )}
    </>
  );
}
export function App({
  user,
  logout,
  newSignIn,
}: {
  user: Client;
  logout: () => void;
  newSignIn: boolean;
}) {
  const [inbox, setInbox] = useState(false);
  const [removed, revision] = useState(0);
  const [link, setLink] = useState<{ v: Video; at: number }>();
  const [sectionsHome, changeSections] = useState(homeSections);
  const [rulesLocal, setLocal] = useState(localFilters);
  function changeLocal(next: typeof rulesLocal) {
    setLocal(next);
    store("localFilters", next);
  }
  const [economy, savePower] = useState(() => read("economy", false));
  const [dismissed, hide] = useState(() => snapshot("dismissed"));
  const [hiding, pendingHide] = useState("");
  const hidden = new Set(
    dismissed.filter(([, until]) => until > Date.now()).map(([key]) => key),
  );
  if (hiding) hidden.add(hiding);
  function dismiss(key: string) {
    const entries: [string, number][] = snapshot("dismissed")
      .filter(([id, t]) => id !== key && t > Date.now())
      .slice(-199);
    entries.push([key, Date.now() + 86400000]);
    hide(entries);
    saveSnapshot("dismissed", entries);
  }
  const guest = isGuest(user);
  const feedbackBusy = useRef(false);
  const [sending, send] = useState(false);
  const [route, go] = useState<Route>(begin);
  const appearance = useAppearance();
  useRowMotion();
  const [transfer, take] = useState(() => incomingQueue());
  const [shared, receive] = useState(incoming);
  useLayoutEffect(() => {
    if (shared || transfer) history.replaceState(history.state, "", "/");
    return attachHistory();
  }, []);
  useLayoutEffect(() => {
    function handle() {
      const list = incomingQueue();
      if (list) {
        take(list);
        history.replaceState(history.state, "", "/");
        return;
      }
      const link = incoming();
      if (link) {
        history.replaceState(history.state, "", "/");
        receive(link);
      }
    }
    handle();
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  const [video, watch] = useState<Video>();
  const selectedAt = useRef(0);
  const [lookupOnly, limitData] = useState(limitedPreload);
  const [localRank, enableRank] = useState(() =>
    read<boolean>("localRank", false),
  );
  const [balance, setBalance] = useState(() =>
    read<number>("discoveryBalance", 50),
  );
  const [mobile, setMobile] = useState(() => read("mobileHome", true));
  const [prepare, setPrepare] = useState(() => read("prepare", true));
  const [previewHistory, syncPreviews] = useState(() =>
    read("previewHistory", false),
  );
  const [previewPrefs, configurePreviews] = useState(previewOptions);
  const [previews, setPreviews] = useState(() => read("previews", prepare));
  const previewTime = useRef<number | undefined>(undefined);
  const [sleep, setSleep] = useState(0);
  useEffect(() => {
    if (!video || sleep === -1) setSleep(0);
  }, [video?.id]);
  const [mini, shrink] = useState(false);
  const [menu, options] = useState<Video>();
  const account = useProfile(user, route.tab === "You");
  const [importing, importGuest] = useState(
    () =>
      newSignIn && !guest && !read("guestOffered", false) && !!hasGuestData(),
  );
  const closeImport = () => {
    store("guestOffered", true);
    importGuest(false);
    bookmarks(read<Video[]>("saved", []));
  };
  const [settings, configure] = useState(false);

  const [sharing, shareStats] = useState(sharesPerformance);
  const [reporting, showReporting] = useState(reportingEnabled);
  const [saved, bookmarks] = useState(() => read<Video[]>("saved", []));
  const [mode, prefer] = useState<SkipMode>(() => read("skip", "Auto"));
  const [branding, brand] = useState<Branding>(() =>
    read("branding", "Titles"),
  );
  const [originals, override] = useState(new Set<string>());
  function flip(id: string) {
    override((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const [seek, steps] = useState(() => read<number>("seek", 10));
  const [rules, changeRules] = useState<Rules>(() => ({
    ...defaults,
    ...read("rules", {}),
  }));
  function setRules(next: Rules) {
    changeRules(next);
    store("rules", next);
  }
  const [message, tell] = useState("");
  const [refresh, update] = useState(0);
  const clock = useRef(0);
  const full = !!video && !mini;
  const originTab = useRef("Shorts");
  const [locked, setLocked] = useState(() => read("lockPlayback", true));
  function lockPlayback(enabled: boolean) {
    store("lockPlayback", enabled);
    setLocked(enabled);
  }
  const navigation = (
    (appearance.historyFirst
      ? ["Home", "History", "Subscriptions", "Shorts", "You"]
      : Object.keys(tabs)) as (keyof typeof tabs)[]
  ).filter((t) => !guest || t !== "Subscriptions");
  const navRef = useTabDrag(
    !full || !!video?.short,
    full ? originTab.current : route.tab,
    navigation.join(),
  );

  const { tab, arg } = route;
  function notify(t: string) {
    tell(t);
    clearTimeout(clock.current);
    clock.current = window.setTimeout(() => tell(""), 2600);
  }
  function setMode(m: SkipMode) {
    prefer(m);
    store("skip", m);
  }
  const [saving, save] = useState<Video>();
  function bookmark(v: Video) {
    const rest = saved.filter((x) => x.id !== v.id),
      remove = rest.length !== saved.length;
    const next = remove ? rest : [v, ...rest];
    bookmarks(next);
    store("saved", next);
    notify(remove ? "Removed from saved" : "Saved on this device");
  }
  function share(v: Video, time = 0) {
    if (time >= 1 && Number.isFinite(time))
      setLink({ v, at: Math.floor(time) });
    else void shareLink(v);
  }
  async function shareLink(v: Video, at = 0) {
    setLink(undefined);
    const url =
      (v.short && !at
        ? "https://www.youtube.com/shorts/"
        : "https://youtu.be/") +
      v.id +
      (at ? "?t=" + at : "");
    try {
      if (navigator.share) await navigator.share({ title: v.title, url });
      else {
        await navigator.clipboard.writeText(url);
        notify(tr("Link copied"));
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        window.prompt("Copy video link", url);
    }
  }
  function open(tab: string, arg = "", title = tab, selection?: string) {
    if (video?.short) {
      queue.current = { items: [], token: "" };
      watch(undefined);
    } else if (video) shrink(true);
    if (tab === "Search" && arg) {
      // A new submission should re-run the search. Going Back still reads cache.
      if (navigator.onLine)
        cache.delete(keyFor({ tab, arg, title, selection }));
      if (!searchPrefs().paused)
        store(
          "search",
          [
            arg,
            ...read<string[]>("search", []).filter(
              (s) => s.toLocaleLowerCase() !== arg.toLocaleLowerCase(),
            ),
          ].slice(0, 12),
        );
    }
    if (
      [
        "History",
        "Liked",
        "Subscriptions",
        "Playlists",
        "Watch later",
      ].includes(tab)
    )
      cache.delete(tab + "/");
    const next = { tab, arg, title, selection };
    if (keyFor(next) === keyFor(route) && !full) {
      feedScroller().scrollTo(0, 0);
      update((n) => n + 1);
      return;
    }
    scrolls.delete(keyFor(next));
    filters.delete(keyFor(next));
    if (!full) {
      rememberScroll(keyFor(route));
      captureFeed(route);
    }
    navigate(next, full);
    go(next);
  }
  function channel(v: Video) {
    if (/^UC[\w-]{22}$/.test(v.channel)) open("Channel", v.channel, v.by);
    else if (v.by) open("Search", v.by);
  }
  const [upNext, setQueue] = useState(() =>
    guest ? read<Video[]>("guestQueue", []) : snapshot("queue"),
  );
  const [repeat, setRepeat] = useState(
    () => !!upNext.length && read<boolean>("repeatQueue", false),
  );
  function cycle(enabled: boolean) {
    setRepeat(enabled);
    store("repeatQueue", enabled);
  }
  const [queueOpen, showQueue] = useState(false);
  const releaseStats = settings ? releases() : [];
  function comparison(kind: "cold" | "prepared") {
    const rows = releaseStats.filter(
      (r) => r[kind === "cold" ? "coldStarts" : "preparedStarts"] > 0,
    );
    if (rows.length < 2) return null;
    const average = (r: (typeof rows)[number]) =>
      kind === "cold"
        ? r.coldMs / r.coldStarts
        : r.preparedMs / r.preparedStarts;
    const change = Math.round(average(rows[0]) - average(rows[1]));
    return (
      <p>
        {kind === "cold" ? tr("Cold") : tr("Prepared")}
        {tr(" · v")}
        {rows[0].version}
        {tr(" vs v")}
        {rows[1].version} ·{" "}
        {change === 0
          ? tr("unchanged")
          : Math.abs(change) + " ms " + (change > 0 ? "slower" : "faster")}
      </p>
    );
  }
  const replayRevision = useRef(0);
  const paste = usePasteVideo(
    (v, time) => {
      play(v, undefined, time);
    },
    (items, first) => {
      const ids = new Set(items.map((v) => v.id));
      const rest = upNext.filter((v) => !ids.has(v.id));
      updateQueue(first ? [...items, ...rest] : [...rest, ...items]);
      notify(
        items.length === 1
          ? "Added to queue"
          : items.length + " videos added to queue",
      );
    },
    (id, seed) =>
      id.startsWith("RD")
        ? open("Mix", id, "Mix", seed)
        : open("Playlist", id, "Playlist"),
  );
  const unobstructed =
    !paste.active &&
    !shared &&
    !video &&
    !settings &&
    !menu &&
    !queueOpen &&
    !inbox &&
    !link;
  const updates = useUpdates(
    unobstructed && !message && tab === "Home" && !route.selection,
  );
  const inline =
    !economy &&
    previews &&
    unobstructed &&
    ((tab === "Home" && previewPrefs.home) ||
      (tab === "Search" && !!arg && previewPrefs.search) ||
      (tab === "Subscriptions" && !guest && previewPrefs.subscriptions));
  useFeedPreparation(!economy && prepare && unobstructed, inline);
  useEffect(() => {
    if (economy || !prepare || video || !canPrepare()) return;
    return warmFormats();
  }, [economy, prepare, !!video]);
  function updateQueue(list: Video[]) {
    if (!list.length) cycle(false);
    setQueue(list);
    if (guest) store("guestQueue", list);
    else saveSnapshot("queue", list);
  }
  useEffect(() => {
    const pending = pendingQueue();
    if (!pending.length) return;
    const next = [
      ...upNext,
      ...pending.filter((v) => !upNext.some((x) => x.id === v.id)),
    ];
    setQueue(next);
    if (guest) {
      store("guestQueue", next);
      if (JSON.stringify(read("guestQueue", [])) === JSON.stringify(next))
        store("offlineQueue", []);
    } else
      void saveSnapshot("queue", next)?.then((ok) => {
        if (ok) store("offlineQueue", []);
      });
    notify(tr("Offline queue restored"));
  }, []);
  function enqueue(v: Video, first: boolean) {
    const rest = upNext.filter((x) => x.id !== v.id);
    updateQueue(first ? [v, ...rest] : [...rest, v]);
    options(undefined);
    notify(first ? "Playing next" : "Added to queue");
  }
  function consume(v: Video) {
    if (upNext.some((x) => x.id === v.id))
      updateQueue(upNext.filter((x) => x.id !== v.id));
  }
  const [listenNext, setListenNext] = useState(false);
  const previousVideos = useRef<Video[]>([]);
  function trackVideo(target: Video) {
    if (!video || video.short || target.short) {
      previousVideos.current = [];
      return;
    }
    if (target.id !== video.id)
      previousVideos.current = [...previousVideos.current.slice(-19), video];
  }
  function advance(listen: boolean, target = upNext[0]) {
    if (!target) return;
    if (repeat && video && target.id === upNext[0]?.id) {
      updateQueue([...upNext.slice(1).filter((v) => v.id !== video.id), video]);
    } else consume(target);
    setListenNext(listen);
    selectedAt.current = performance.now();
    previewTime.current = target.queueStart;
    trackVideo(target);
    watch(withoutQueueStart(target));
  }
  const queue = useRef<Page>({ items: [], token: "" });
  const pendingShort = useRef<Page | null>(null);
  const shortIndex = video?.short
    ? queue.current.items.findIndex((c) => c.id === video.id)
    : -1;

  function withoutQueueStart({ queueStart, ...v }: Video) {
    return v;
  }
  function play(v: Video, list?: Page, time?: number) {
    if (v.queueStart !== undefined) {
      time ??= v.queueStart;
      v = withoutQueueStart(v);
    }
    if (v.short) {
      originTab.current = tab;
      clearReels();
      shortStep(0);
    }
    if (v.short) {
      // A feed tap starts a new session, even halfway through a shelf.
      const offset = list?.items.findIndex((c) => c.id === v.id) ?? -1;
      const remaining = list && offset >= 0 ? list.items.slice(offset + 1) : [];
      queue.current = {
        items: [v, ...(list?.clipLibrary ? remaining : rankClips(remaining))],
        clipLibrary: list?.clipLibrary,
        following: list?.following,
        token: list?.token || "",
      };
    }
    showVideo(v, time);
  }
  function showVideo(v: Video, time?: number) {
    if (
      video?.id === v.id &&
      (time !== undefined || v.podcast !== video.podcast)
    )
      replayRevision.current++;
    if (video?.id !== v.id) signal(v, "open");
    if (!guest) markRead([v.id]);
    previewTime.current = time;
    if (video?.id !== v.id || video?.podcast !== v.podcast)
      setListenNext(!!v.podcast);
    consume(v);
    if (!full) {
      rememberScroll(keyFor(route));
      captureFeed(route);
      history.pushState({ profile: profilePrefix(), route, watch: true }, "");
    }
    selectedAt.current = performance.now();
    trackVideo(v);
    watch(v);
    shrink(false);
  }
  const batchRequest = useRef<{ page: Page; result: Promise<Page> } | null>(
    null,
  );
  function nextBatch(current: Page) {
    if (
      batchRequest.current?.page.items === current.items &&
      batchRequest.current.page.token === current.token
    )
      return batchRequest.current.result;
    // Start the first Short immediately. Let the queue effect load its continuation.
    const result = (async () => {
      let batch = await sequence(
        user,
        current.token ? current : undefined,
        current.items.length ? 2 : 1,
      );
      const old = new Set(current.items.map((v) => v.id));
      const recent = new Set(
        read("freshShorts", true) ? read<string[]>("recentShorts", []) : [],
      );
      const fresh = rankClips(batch.items.filter((v) => !old.has(v.id))).some(
        (v) => !recent.has(v.id),
      );
      if (
        !fresh &&
        batch.token &&
        queue.current === current &&
        !document.hidden
      )
        batch = await sequence(user, batch).catch(() => batch);
      return batch;
    })().finally(() => {
      if (
        batchRequest.current?.page.items === current.items &&
        batchRequest.current.page.token === current.token
      )
        batchRequest.current = null;
    });
    batchRequest.current = { page: current, result };
    return result;
  }
  useEffect(() => {
    const current = queue.current;
    if (
      current.clipLibrary ||
      current.following ||
      !prepare ||
      !full ||
      shortIndex < 0 ||
      current.items[shortIndex + clipLookahead(!!current.token)]
    )
      return;
    const timer = setTimeout(() => {
      if (!canPrepare() || pendingShort.current === current) return;
      void nextBatch(current)
        .then((batch) => {
          if (
            !canPrepare() ||
            current !== queue.current ||
            pendingShort.current === current
          )
            return;
          const ids = new Set(current.items.map((v) => v.id));
          const extra = rankClips(batch.items.filter((v) => !ids.has(v.id)));
          if (!extra.length) return;
          queue.current = {
            items: [...current.items.slice(-100), ...extra],
            token: batch.token,
          };
          watch((v) => (v?.id === current.items[shortIndex].id ? { ...v } : v));
        })
        .catch(() => {});
    }, 450);
    return () => clearTimeout(timer);
  }, [prepare, full, video?.id, shortIndex]);
  async function stepShort(direction: number) {
    const current = queue.current;
    const requestRoute = history.state?.route;
    if (direction < 0 && shortIndex <= 0) return;
    const target = current.items[shortIndex + direction];
    if (target) {
      // Invalidate any outstanding sequence request from the clip we left.
      queue.current = { ...current };
      shortStep(direction);
      return showVideo(target, reelTime(target.id));
    }
    if (current.clipLibrary) {
      notify(tr("End of selected Shorts"));
      return;
    }
    if (current.following) {
      notify(tr("End of followed Shorts"));
      return;
    }
    if (pendingShort.current === current) return;
    pendingShort.current = current;
    try {
      const batch = await nextBatch(current);
      if (
        queue.current !== current ||
        history.state?.route !== requestRoute ||
        document.hidden ||
        !!history.state?.watch !== full
      )
        return;
      const ids = new Set(current.items.map((v) => v.id));
      const extra = rankClips(batch.items.filter((v) => !ids.has(v.id)));
      if (!extra.length) throw Error();
      queue.current = {
        items: [...current.items.slice(-100), ...extra],
        token: batch.token,
      };
      shortStep(direction);
      showVideo(extra[0]);
    } catch {
      if (queue.current === current)
        notify(tr("No more Shorts available right now."));
    } finally {
      if (pendingShort.current === current) pendingShort.current = null;
    }
  }
  function minimize() {
    if (history.state?.watch) history.back();
    else shrink(true);
  }
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) saveVisits();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", saveVisits);
    const back = (e: PopStateEvent) => {
      if (/^#(share|queue)=/.test(location.hash)) return;
      if (e.state?.profile !== profilePrefix()) {
        const route = pop(null);
        history.replaceState({ profile: profilePrefix(), route, depth: 1 }, "");
        go(route);
        watch(undefined);
        shrink(false);
        return;
      }
      go(pop(e.state));
      if (!e.state?.watch) queue.current = { items: [], token: "" };
      if (!e.state?.watch) watch((v) => (v?.short ? undefined : v));
      shrink(!e.state?.watch);
      options(undefined);
      save(undefined);
      configure(false);
    };
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", saveVisits);
    };
  }, []);
  useEdgeBack(full, route, !!video?.short);
  const close = () => options(undefined);
  return (
    <Context.Provider
      value={{
        user,
        play,
        previewHistory: !guest && previewHistory,
        previewPrefs,
        menu: options,
        channel,
        saved,
        batch: (action, rows) => {
          const ids = new Set(rows.map((v) => v.id));
          if (action === "append") {
            const queued = new Set(upNext.map((v) => v.id));
            const additions = rows.filter(
              (v) => !v.upcoming && !queued.has(v.id),
            );
            if (additions.length) updateQueue([...upNext, ...additions]);
            notify(
              additions.length ? tr("Queue updated") : tr("Already in queue"),
            );
          } else if (action === "queue") {
            updateQueue([
              ...new Map(
                [...upNext, ...rows.filter((v) => !v.upcoming)].map((v) => [
                  v.id,
                  v,
                ]),
              ).values(),
            ]);
            notify(tr("Queue updated"));
          } else {
            const next =
              action === "remove"
                ? saved.filter((v) => !ids.has(v.id))
                : [...rows, ...saved.filter((v) => !ids.has(v.id))];
            store("saved", next);
            if (JSON.stringify(read("saved", [])) !== JSON.stringify(next))
              return notify(tr("Couldn’t save changes"));
            bookmarks(next);
            notify(tr("Saved videos updated"));
          }
        },
        save: guest ? bookmark : save,
        share,
        notify,
        branding,
        originals,
        flip,
        seek,
        rules,
        setRules,
        mode,
        setMode,
      }}
    >
      {(!full || video?.short) && (
        <div className={installedFeed() ? "installedFeed" : "browserFeed"}>
          <main inert={full} className={mini && video ? "space" : ""}>
            <header className="top">
              {tab === "Search" ? (
                <SearchBox
                  review={paste.review}
                  play={(v, time) => play(v, undefined, time)}
                  key={arg}
                  user={user}
                  initial={arg}
                  submit={(q) => open("Search", q)}
                />
              ) : (
                <>
                  {tab === "Home" ? (
                    <div className="brand">
                      <img src="/icon.svg" alt="" />
                      <span>{tr("iTube")}</span>
                    </div>
                  ) : (
                    <div className="heading">
                      {!(tab in tabs) && (
                        <button
                          aria-label={tr("Back")}
                          onClick={() => history.back()}
                        >
                          <ChevronLeft />
                        </button>
                      )}
                      <strong>
                        {route.arg ? route.title : tr(route.title)}
                      </strong>
                    </div>
                  )}
                  <div className="actions">
                    {guest && tab === "Home" && (
                      <button className="guestBadge" onClick={logout}>
                        {tr("Sign in")}
                      </button>
                    )}
                    {!guest && tab === "Home" && (
                      <Inbox
                        visible={inbox}
                        toggle={setInbox}
                        openChannel={(id) => open("Channel", id, "Channel")}
                      />
                    )}
                    {(upNext.length > 0 || tab === "You") && (
                      <button
                        aria-label={tr("Queue")}
                        onClick={() => showQueue(true)}
                      >
                        <ListVideo />
                      </button>
                    )}
                    {tab !== "You" &&
                      tab !== "Saved" &&
                      !(guest && tab === "History") && (
                        <button
                          className="feed-refresh"
                          aria-label={tr("Refresh")}
                          onClick={() => {
                            feedScroller().scrollTo(0, 0);
                            update((n) => n + 1);
                          }}
                        >
                          <RotateCw size={20} />
                        </button>
                      )}
                    {paste.button}
                    <button
                      aria-label={tr("Search")}
                      onClick={() => open("Search")}
                    >
                      <Search />
                    </button>
                    <button
                      aria-label={tr("Settings")}
                      onClick={() => configure(true)}
                    >
                      <Settings size={22} />
                    </button>
                  </div>
                </>
              )}
            </header>
            <Feed
              settings={settings}
              sectionsHome={sectionsHome}
              key={keyFor(route) + (tab === "History" ? removed : "")}
              queueMix={(rows, first) => {
                const additions = rows.filter(
                  (v) => !v.upcoming && v.id !== video?.id,
                );
                if (!additions.length) return notify(tr("Already playing"));
                const ids = new Set(additions.map((v) => v.id));
                const rest = upNext.filter((v) => !ids.has(v.id));
                updateQueue(
                  first ? [...additions, ...rest] : [...rest, ...additions],
                );
                notify(tr("Queue updated"));
              }}
              startList={(items, time) => {
                if (
                  upNext.length &&
                  !confirm(tr("Replace the current queue with this playlist?"))
                )
                  return false;
                cycle(false);
                showVideo(items[0], time);
                if (items[0].podcast) setListenNext(true);
                updateQueue(items.slice(1));
                return true;
              }}
              rename={(title) => go(retitle({ ...route, title }))}
              route={route}
              open={open}
              user={user}
              saved={saved}
              hidden={hidden}
              rulesLocal={rulesLocal}
              changeLocal={changeLocal}
              covered={full}
              previews={inline}
              mobile={mobile}
              localRank={localRank}
              balance={balance}
              refresh={refresh}
            />
          </main>
        </div>
      )}
      {(!full || video?.short) && (
        <div className="navAnchor">
          <nav ref={navRef}>
            {navigation.map((t) => {
              const Icon = tabs[t];
              const selected = (full ? originTab.current : tab) === t;
              return (
                <button
                  key={t}
                  aria-label={tr(t === "Shorts" ? "Watch Shorts" : t)}
                  aria-current={selected ? "page" : undefined}
                  onClick={() =>
                    t === "Shorts"
                      ? ((originTab.current = "Shorts"), stepShort(1))
                      : open(t)
                  }
                >
                  {t === "You" && account ? (
                    <Avatar name={account.name} url={account.url} />
                  ) : (
                    <Icon
                      fill={
                        selected && t !== "History" ? "currentColor" : "none"
                      }
                    />
                  )}
                  {!full && <span className="tabLabel">{tr(t)}</span>}
                </button>
              );
            })}
          </nav>
        </div>
      )}
      {video && (
        <Player
          key={video.id + ":" + replayRevision.current}
          sleep={sleep}
          setSleep={setSleep}
          locked={locked}
          economy={economy}
          lockPlayback={lockPlayback}
          startListening={listenNext}
          queued={upNext[0]}
          advance={advance}
          showQueue={() => showQueue(true)}
          selectedAt={selectedAt.current}
          previewTime={previewTime.current}
          previousShort={
            shortIndex > 0 ? queue.current.items[shortIndex - 1] : undefined
          }
          nextShort={
            shortIndex >= 0 ? queue.current.items[shortIndex + 1] : undefined
          }
          previousVideo={
            previousVideos.current.length
              ? (listen) => {
                  const previous = previousVideos.current.pop();
                  if (previous) {
                    selectedAt.current = performance.now();
                    previewTime.current = undefined;
                    setListenNext(listen);
                    watch(previous);
                  }
                }
              : undefined
          }
          firstShort={shortIndex === 0}
          item={video}
          mini={mini}
          stepShort={stepShort}
          search={(q) => open("Search", q, "Search", q ? "Shorts" : undefined)}
          minimize={minimize}
          close={() => {
            returnToCard(video.id);
            watch(undefined);
          }}
          expand={() => play(video)}
        />
      )}
      {paste.sheet}
      {shared && (
        <Sheet title={tr("Shared video")} close={() => receive(undefined)}>
          <div className="list">
            <Thumbnail id={shared.video.id} short={shared.video.short} />
            {shared.time !== undefined && (
              <small>
                {tr("Start at")} {formatTime(shared.time)}
                {shared.video.sectionEnd
                  ? " – " + formatTime(shared.video.sectionEnd)
                  : ""}
              </small>
            )}
            <button
              onClick={() => {
                receive(undefined);
                play(
                  shared.video,
                  undefined,
                  shared.time ?? (shared.video.sectionEnd ? 0 : undefined),
                );
              }}
            >
              {tr("Play shared ")}
              {shared.video.short ? tr("Short") : tr("video")}
            </button>
            {!shared.video.short && (
              <button
                onClick={() => {
                  receive(undefined);
                  enqueue({ ...shared.video, queueStart: shared.time }, false);
                }}
              >
                {tr("Add to queue")}
              </button>
            )}
          </div>
        </Sheet>
      )}
      {transfer && (
        <Sheet title={tr("Receive queue")} close={() => take(undefined)}>
          <Review
            key={transfer.map((v) => v.id + ":" + v.queueStart).join(",")}
            items={transfer}
            queued={upNext}
            current={video || undefined}
            accept={(list, mode) => {
              take(undefined);
              if (mode === "play") {
                play(list[0], undefined, list[0].queueStart);
                updateQueue(list.slice(1));
              } else {
                updateQueue(
                  mode === "next" ? [...list, ...upNext] : [...upNext, ...list],
                );
                showQueue(true);
              }
            }}
          />
        </Sheet>
      )}
      {queueOpen && (
        <Queue
          current={video || undefined}
          receive={(list) => {
            showQueue(false);
            take(list);
          }}
          items={upNext}
          listen={() => {
            showQueue(false);
            play(upNext[0]);
            setListenNext(true);
          }}
          repeat={repeat}
          cycle={cycle}
          close={() => showQueue(false)}
          update={updateQueue}
          play={(v) => {
            showQueue(false);
            play(v);
          }}
        />
      )}
      {saving && (
        <Save
          item={saving}
          key={"save-" + saving.id}
          close={() =>
            save((current) => (current === saving ? undefined : current))
          }
          local={() => bookmark(saving)}
        />
      )}
      {link && (
        <Sheet title={tr("Share video")} close={() => setLink(undefined)}>
          <div className="list">
            <button onClick={() => void shareLink(link.v)}>
              {tr("Share from beginning")}
            </button>
            <button onClick={() => void shareLink(link.v, link.at)}>
              {tr("Share at ")}
              {formatTime(link.at)}
            </button>
          </div>
        </Sheet>
      )}
      {menu && (
        <Sheet title={tr("Video options")} close={close}>
          <div className="contextPreview">
            <Thumbnail id={menu.id} short={menu.short} />
            <strong>{menu.by || menu.duration || "Video"}</strong>
          </div>
          <div className="list">
            {sourceId(menu) &&
              !rulesLocal.muted.some((c) => c.id === sourceId(menu)) && (
                <button
                  onClick={() => {
                    changeLocal({
                      ...rulesLocal,
                      muted: [
                        ...rulesLocal.muted,
                        { id: sourceId(menu), name: menu.by || menu.channel },
                      ],
                    });
                    close();
                    notify(tr("Muted on Home and Subscriptions"));
                  }}
                >
                  {tr("Mute channel in feeds")}
                </button>
              )}
            {tab === "Home" && (
              <button
                onClick={() => {
                  signal(menu, "dismiss");
                  dismiss(menu.id);
                  close();
                  notify(tr("Hidden on this device for 24 hours"));
                }}
              >
                {tr("Hide for 24 hours")}
              </button>
            )}
            {guest && tab === "History" && (
              <button
                onClick={() => {
                  store(
                    "history",
                    read<Video[]>("history", []).filter(
                      (v) => v.id !== menu.id,
                    ),
                  );
                  store("pos:" + menu.id, null);
                  saveSnapshot(
                    "resume",
                    snapshot("resume").filter((v) => v.id !== menu.id),
                  );
                  close();
                  revision((x) => x + 1);
                }}
              >
                {tr("Remove from local history")}
              </button>
            )}
            {!guest &&
              tab === "History" &&
              (historyRemoval.has(menu) ? (
                <button
                  disabled={sending}
                  onClick={async () => {
                    const token = historyRemoval.get(menu);
                    if (
                      !token ||
                      !window.confirm(
                        "Remove this video from YouTube watch history?",
                      )
                    )
                      return;
                    send(true);
                    try {
                      const r = await user.actions.execute("/feedback", {
                        client: "TV",
                        feedbackTokens: [token],
                      });
                      if (
                        !accepted(r) ||
                        r.data.feedbackResponses?.[0]?.isProcessed !== true
                      )
                        throw Error();
                      const page = cache.get("History/");
                      if (page)
                        cache.set("History/", {
                          ...page,
                          items: page.items.filter((v) => v.id !== menu.id),
                        });
                      store("pos:" + menu.id, null);
                      saveSnapshot(
                        "resume",
                        snapshot("resume").filter((v) => v.id !== menu.id),
                      );
                      revision((n) => n + 1);
                      notify(tr("Removed from watch history"));
                    } catch {
                      reportError("history_removal");
                      notify(
                        tr("Couldn’t confirm history removal on YouTube."),
                      );
                    } finally {
                      send(false);
                      close();
                    }
                  }}
                >
                  {tr("Remove from watch history")}
                </button>
              ) : (
                <a
                  href="https://www.youtube.com/feed/history"
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr("Manage history on YouTube")}
                </a>
              ))}
            {!guest &&
              tab === "Home" &&
              feedback.get(menu)?.map(({ title, token }) => (
                <button
                  key={title}
                  disabled={sending}
                  onClick={async () => {
                    if (sending || feedbackBusy.current) return;
                    feedbackBusy.current = true;
                    const target =
                      title.toLowerCase().includes("channel") && menu.channel
                        ? menu.channel
                        : menu.id;
                    send(true);
                    pendingHide(target);
                    close();
                    try {
                      const r = await user.actions.execute("/feedback", {
                        client: "TV",
                        feedbackTokens: [token],
                      });
                      if (
                        !accepted(r) ||
                        r.data.feedbackResponses?.[0]?.isProcessed !== true
                      )
                        throw Error();
                      dismiss(target);
                      notify(tr("Feedback sent to YouTube"));
                    } catch {
                      notify(tr("Couldn’t confirm feedback on YouTube."));
                    } finally {
                      send(false);
                      feedbackBusy.current = false;
                      pendingHide("");
                    }
                  }}
                >
                  {title}
                </button>
              ))}
            {!menu.short && menu.id !== video?.id && (
              <>
                <button onClick={() => enqueue(menu, true)}>
                  <ListStart />
                  {tr("Play next")}
                </button>
                <button onClick={() => enqueue(menu, false)}>
                  <ListPlus />
                  {tr("Add to queue")}
                </button>
              </>
            )}
            <button
              onClick={() => {
                close();
                showQueue(true);
              }}
            >
              <ListVideo />
              {tr("Queue · ")}
              {upNext.length}
            </button>
            <button
              onClick={() => {
                if (guest) bookmark(menu);
                else save(menu);
                close();
              }}
            >
              <ListVideo />
              {guest
                ? saved.some((v) => v.id === menu.id)
                  ? tr("Remove from saved")
                  : tr("Save on this device")
                : tr("Save to playlist")}
            </button>
            {branding !== "Off" && (
              <>
                <div className="original">
                  <Thumbnail id={menu.id} short={menu.short} />
                  <div>
                    <small>{tr("Original")}</small>
                    {menu.title}
                  </div>
                </div>
                <button
                  onClick={() => {
                    flip(menu.id);
                    close();
                  }}
                >
                  {originals.has(menu.id)
                    ? tr("Use DeArrow")
                    : tr("Show original")}
                </button>
              </>
            )}
            <button
              onClick={() => {
                bookmark(menu);
                close();
              }}
            >
              {saved.some((v) => v.id === menu.id) ? (
                <>
                  <BookmarkCheck />
                  {tr("Remove from saved")}
                </>
              ) : (
                <>
                  <Bookmark />
                  {tr("Save on this device")}
                </>
              )}
            </button>
            <button
              onClick={() => {
                void share(menu);
                close();
              }}
            >
              <Share2 />
              {tr("Share")}
            </button>
            {!!menu.by && (
              <button
                onClick={() => {
                  channel(menu);
                  close();
                }}
              >
                <UserRound />
                {menu.channel ? tr("View channel") : "Search for " + menu.by}
              </button>
            )}
          </div>
        </Sheet>
      )}
      {importing && (
        <Sheet title={tr("Import guest data")} close={closeImport}>
          <GuestImport user={user} close={closeImport} />
        </Sheet>
      )}
      {settings && (
        <SettingsSheet
          guest={guest}
          updates={updates}
          close={() => configure(false)}
          logout={logout}
          imports={
            <>
              {!guest && !!hasGuestData() && (
                <button
                  onClick={() => {
                    configure(false);
                    importGuest(true);
                  }}
                >
                  <FolderInput className="settingIcon" />
                  {tr("Import guest data")}
                </button>
              )}
              {unclaimed().length > 0 && (
                <button
                  onClick={() => {
                    if (
                      !confirm(
                        tr(
                          "Earlier versions saved local data across all accounts. Import searches, bookmarks, positions and preferences into this account? Only do this on your own device.",
                        ),
                      )
                    )
                      return;
                    try {
                      importPrevious();
                      location.reload();
                    } catch {
                      notify(tr("Storage full. Free space and retry import."));
                    }
                  }}
                >
                  <FolderInput className="settingIcon" />
                  {tr("Import pre-1.19 local data")}
                </button>
              )}
            </>
          }
          pages={{
            appearance: appearance.controls,
            links: appearance.links,
            feed: (
              <>
                <SectionOptions
                  guest={guest}
                  value={sectionsHome}
                  set={changeSections}
                />
                <h3>{tr("Home")}</h3>
                <DiscoverySettings
                  enabled={localRank}
                  change={enableRank}
                  balance={balance}
                  setBalance={setBalance}
                />
                <section>
                  <label data-setting="shorts" className="row">
                    {tr("Prefer new Shorts")}
                    <input
                      type="checkbox"
                      role="switch"
                      defaultChecked={read("freshShorts", true)}
                      onChange={(e) => {
                        store("freshShorts", e.target.checked);
                        if (!e.target.checked) {
                          store("recentShorts", []);
                          store("clipHistory", []);
                        }
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Prefer unplayed clips on new shelves and future swipes. Turning off clears the last 200 clip IDs.",
                    )}
                  </small>
                </section>
                <section>
                  {guest && (
                    <>
                      <label data-setting="guest" className="row">
                        {tr("Personalize guest Home")}
                        <input
                          type="checkbox"
                          role="switch"
                          defaultChecked={read("personalize", true)}
                          onChange={(e) =>
                            store("personalize", e.target.checked)
                          }
                        />
                      </label>
                      <small>
                        {tr(
                          "Rank recommendations using follows, bookmarks and local history on the next refresh. When Home is empty, load a public channel from these choices.",
                        )}
                      </small>
                    </>
                  )}
                  <label data-setting="layout" className="row">
                    {tr("Mobile Home layout")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={mobile}
                      onChange={(e) => {
                        setMobile(e.target.checked);
                        store("mobileHome", e.target.checked);
                        if (tab === "Home") feedScroller().scrollTo(0, 0);
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Space out Shorts and repeated channels. Group mixes and live streams. Turn off to use YouTube’s order after refreshing.",
                    )}
                  </small>
                </section>
                <FilterOptions value={rulesLocal} change={changeLocal} />
                <h3>{tr("Video previews")}</h3>
                <section>
                  <label data-setting="previews" className="row">
                    {tr("Playback in feeds")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={previews}
                      onChange={(e) => {
                        setPreviews(e.target.checked);
                        store("previews", e.target.checked);
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Play muted videos in selected feeds. Uses mobile data and Wi-Fi.",
                    )}
                  </small>
                  {previews && (
                    <PreviewOptions
                      value={previewPrefs}
                      change={configurePreviews}
                      guest={guest}
                    />
                  )}
                  {!guest && (
                    <>
                      <label data-setting="previewHistory" className="row">
                        {tr("Preview watch history")}
                        <input
                          type="checkbox"
                          role="switch"
                          disabled={!previews}
                          checked={previewHistory}
                          onChange={(e) => {
                            syncPreviews(e.target.checked);
                            store("previewHistory", e.target.checked);
                          }}
                        />
                      </label>
                      <small>
                        {tr(
                          "Add previews watched for 10 seconds to YouTube history. This can change your recommendations.",
                        )}
                      </small>
                    </>
                  )}
                </section>
              </>
            ),
            playback: (
              <>
                <section>
                  <label data-setting="seek" className="row">
                    {tr("Double-tap seek")}
                    <select
                      value={seek}
                      onChange={(e) => {
                        steps(+e.target.value);
                        store("seek", +e.target.value);
                      }}
                    >
                      {[0, 5, 10, 15, 20, 30, 60].map((n) => (
                        <option key={n} value={n}>
                          {n ? n + tr(" seconds") : tr("Off")}
                        </option>
                      ))}
                    </select>
                  </label>
                </section>
                <section>
                  <LockPlayback enabled={locked} change={lockPlayback} />
                </section>
                <h3>{tr("Preloading")}</h3>
                <section>
                  <label data-setting="power" className="row">
                    {tr("Battery saver")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={economy}
                      onChange={(e) => {
                        savePower(e.target.checked);
                        store("economy", e.target.checked);
                        clearPrepared();
                        window.dispatchEvent(new Event("itube-power"));
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Pause feed previews, speculative playback requests and ambient lighting. Your other settings stay saved.",
                    )}
                  </small>
                  <label data-setting="prepare" className="row">
                    {tr("Prepare playback")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={prepare}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setPrepare(enabled);
                        store("previews", previews);
                        store("prepare", enabled);
                        if (!enabled) clearPrepared();
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Preload likely videos and nearby Shorts for a faster start. Uses extra data unless Data Saver is detected.",
                    )}
                  </small>
                  <label data-setting="data" className="row">
                    {tr("Limit preload data")}
                    <input
                      type="checkbox"
                      role="switch"
                      disabled={!prepare}
                      checked={lookupOnly}
                      onChange={(e) => {
                        limitData(e.target.checked);
                        store("lookupOnly", e.target.checked);
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Load only video details ahead of time. On by default in Safari. Feed previews are controlled separately.",
                    )}
                  </small>
                </section>
              </>
            ),
            community: (
              <>
                <section>
                  <label data-setting="dearrow" className="row">
                    {tr("DeArrow")}
                    <select
                      value={branding}
                      onChange={(e) => {
                        brand(e.target.value as Branding);
                        store("branding", e.target.value);
                      }}
                    >
                      {["Off", "Titles", "Thumbnails", "Both"].map((m) => (
                        <option key={m} value={m}>
                          {tr(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    <a
                      href="https://dearrow.ajay.app/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr("DeArrow")}
                    </a>{" "}
                    {tr(
                      "uses community alternatives when available. Thumbnail replacements send video IDs to its image service. Use ⋮ on a video to see the original.",
                    )}
                  </small>
                </section>
                <section>
                  <SkipPreferences />
                  <small>
                    <a
                      href="https://sponsor.ajay.app/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr("SponsorBlock")}
                    </a>{" "}
                    {tr(
                      "and DeArrow look up community data using a short hash prefix. Disable both to stop these requests.",
                    )}
                  </small>
                </section>
              </>
            ),
            privacy: (
              <>
                <Suspense fallback={<p>{tr("Loading backup tools…")}</p>}>
                  <Backup />
                </Suspense>
                <Reading />
                <h3>{tr("Optional reports")}</h3>
                <section>
                  <label data-setting="performance" className="row">
                    {tr("Share playback performance")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={sharing}
                      onChange={(e) => {
                        try {
                          setPerformanceSharing(e.target.checked);
                          shareStats(sharesPerformance());
                        } catch {
                          notify(tr("Couldn’t save this preference."));
                        }
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Optional. Send rounded startup and buffering timings, stream lookup, reuse, failure counts, CDN denials, recoveries and image cache hit rate to this server’s logs when leaving a video. No video or account identifiers.",
                    )}
                  </small>
                  <label data-setting="errors" className="row">
                    {tr("Share error reports")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={reporting}
                      onChange={(e) => {
                        try {
                          setReporting(e.target.checked);
                          showReporting(reportingEnabled());
                        } catch {
                          notify(tr("Couldn’t save this preference."));
                        }
                      }}
                    />
                  </label>
                  <small>
                    {tr(
                      "Share errors and the order and timing of background video events, including pauses and resume results. Send iTube version, app mode, connection and playback state to this server’s logs. No video IDs, playback positions, links, messages or credentials. Unsent reports retry for up to 24 hours. Turn off to delete pending reports and stop sharing.",
                    )}
                  </small>
                </section>
                <h3>{tr("On this device")}</h3>
                <section className="erase">
                  <button
                    onClick={async () => {
                      if (
                        confirm(
                          tr(
                            "Clear this profile’s preferences, saves, queue, cached feed, searches, resume positions and any unclaimed earlier data?",
                          ),
                        )
                      ) {
                        const prefix = profilePrefix();
                        for (const k of [
                          ...unclaimed(),
                          ...Object.keys(localStorage).filter(
                            (k) =>
                              k.startsWith(prefix) ||
                              k === "itube:formatHealth" ||
                              k === "itube:startup" ||
                              k === "itube:releaseStats" ||
                              k.startsWith("itube:logo:"),
                          ),
                        ])
                          localStorage.removeItem(k);
                        setReporting(false);
                        setPerformanceSharing(false);
                        clearSnapshots();
                        shareStats(false);
                        showReporting(false);
                        clearPrepared();
                        clearLogos();
                        clearThumbnails();
                        clearPreviews();
                        clearNavigation();
                        hide([]);
                        setQueue([]);
                        bookmarks([]);
                        await clearPublicImages();
                        location.reload();
                        configure(false);
                      }
                    }}
                  >
                    <Trash2 />
                    {tr("Clear local data")}
                  </button>
                </section>
              </>
            ),
            diagnostics: (
              <>
                <section>
                  <details className="releaseStats">
                    <summary data-setting="release">
                      {tr("Playback by release")}
                    </summary>
                    <p>{startupSummary()}</p>
                    <small>
                      {tr(
                        "Saved on this device for up to five versions. Close the player to include a session.",
                      )}
                    </small>
                    {!releaseStats.length && (
                      <p>
                        {tr(
                          "Open a video and return to the feed to see measurements.",
                        )}
                      </p>
                    )}
                    {comparison("cold")}
                    {comparison("prepared")}
                    {releaseStats.map((r) => (
                      <section key={r.version}>
                        <strong>
                          {tr("v")}
                          {r.version} · {r.plays}{" "}
                          {r.plays === 1 ? tr("play") : tr("plays")}
                        </strong>
                        <dl>
                          {r.preparedStarts > 0 && (
                            <>
                              <dt>{tr("Prepared startup")}</dt>
                              <dd>
                                {Math.round(r.preparedMs / r.preparedStarts)}
                                {tr(" ms · ")}
                                {r.preparedStarts}
                                {tr(" plays")}
                              </dd>
                            </>
                          )}
                          {r.coldStarts > 0 && (
                            <>
                              <dt>{tr("Unprepared startup")}</dt>
                              <dd>
                                {Math.round(r.coldMs / r.coldStarts)}
                                {tr(" ms ·")} {r.coldStarts}
                                {tr(" plays")}
                              </dd>
                            </>
                          )}
                          <dt>{tr("Average startup")}</dt>
                          <dd>
                            {r.plays
                              ? Math.round(r.start / r.plays) + " ms"
                              : "—"}
                          </dd>
                          {r.videoFrames > 0 && (
                            <>
                              <dt>{tr("Video first frame")}</dt>
                              <dd>
                                {Math.round(r.videoFrameMs / r.videoFrames)}
                                {tr(" ms · ")}
                                {r.videoFrames}×
                              </dd>
                            </>
                          )}
                          {r.shortFrames > 0 && (
                            <>
                              <dt>{tr("Shorts first frame")}</dt>
                              <dd>
                                {Math.round(r.shortFrameMs / r.shortFrames)}
                                {tr(" ms · ")}
                                {r.shortFrames}×
                              </dd>
                            </>
                          )}
                          {r.measured > 0 && (
                            <>
                              <dt>{tr("Selection to stream URL")}</dt>
                              <dd>
                                {Math.round(r.streamMs / r.measured)}
                                {tr(" ms")}
                              </dd>
                              <dt>{tr("URL to first frame")}</dt>
                              <dd>
                                {Math.round(r.renderMs / r.measured)}
                                {tr(" ms")}
                              </dd>
                              {r.splitFrames > 0 && (
                                <>
                                  <dt>{tr("URL to metadata")}</dt>
                                  <dd>
                                    {Math.round(r.metadata / r.splitFrames)}
                                    {tr(" ms")}
                                  </dd>
                                  <dt>{tr("Metadata to frame")}</dt>
                                  <dd>
                                    {Math.round(r.decode / r.splitFrames)}
                                    {tr(" ms")}
                                  </dd>
                                </>
                              )}
                              <dt>{tr("Starts taking 2s or more")}</dt>
                              <dd>
                                {r.slow} / {r.measured}
                              </dd>
                            </>
                          )}
                          <dt>{tr("Failed starts")}</dt>
                          <dd>{r.failedStarts}</dd>
                          <dt>{tr("CDN refusals (403)")}</dt>
                          <dd>{r.denials}</dd>
                          <dt>{tr("Successful retries")}</dt>
                          <dd>
                            {r.recoveries
                              ? r.recovered +
                                " / " +
                                r.recoveries +
                                " (" +
                                Math.round((100 * r.recovered) / r.recoveries) +
                                "%)"
                              : "—"}
                          </dd>
                          {r.mounts > 0 && (
                            <>
                              <dt>{tr("Selection to player")}</dt>
                              <dd>
                                {Math.round(r.mount / r.mounts)}
                                {tr(" ms")}
                              </dd>
                              <dt>{tr("Stream recoveries")}</dt>
                              <dd>{r.recoveries}</dd>
                            </>
                          )}
                          {r.shorts > 0 && (
                            <>
                              <dt>{tr("Shorts startup")}</dt>
                              <dd>
                                {Math.round(r.shortStart / r.shorts)}
                                {tr(" ms")}
                              </dd>
                            </>
                          )}
                          <dt>{tr("Prepared streams")}</dt>
                          <dd>
                            {r.prepared} / {r.plays}
                          </dd>
                          <dt>{tr("Players reused")}</dt>
                          <dd>
                            {r.reused} / {r.plays}
                          </dd>
                          <dt>{tr("Buffering")}</dt>
                          <dd>
                            {(r.wait / 1000).toFixed(1)}
                            {tr(" s")}
                          </dd>
                          <dt>{tr("Waits per minute")}</dt>
                          <dd>
                            {r.seconds >= 10
                              ? ((60 * r.stalls) / r.seconds).toFixed(1)
                              : "—"}
                          </dd>
                          <dt>{tr("Frames dropped")}</dt>
                          <dd>
                            {r.frames ? r.dropped + " / " + r.frames : "—"}
                          </dd>
                          <dt>{tr("Request or stream failures")}</dt>
                          <dd>{r.failures}</dd>
                          <dt>{tr("Image cache hits")}</dt>
                          <dd>
                            {r.images
                              ? Math.round((100 * r.hits) / r.images) + "%"
                              : "—"}
                          </dd>
                        </dl>
                      </section>
                    ))}
                  </details>
                </section>
                {!guest && (
                  <section>
                    <CompareFeeds user={user} />
                    <AccountCheck />
                  </section>
                )}
              </>
            ),
          }}
        />
      )}
      {updates.prompt && !video && !message && !settings && !menu && (
        <div className="toast updatePrompt">
          <button
            disabled={updates.status === "Checking…"}
            onClick={updates.install}
          >
            {tr("Reload for iTube ")}
            {updates.available}
          </button>
          <button aria-label={tr("Later")} onClick={updates.dismiss}>
            <X size={18} />
          </button>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {tr(message)}
        </div>
      )}
    </Context.Provider>
  );
}
