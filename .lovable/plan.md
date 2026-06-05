# Performance-Review — Befunde & Maßnahmen

Keine Featureänderung. Alle Schritte additiv und reversibel.

## Befunde (statische Analyse)

| Bereich | Befund | Wirkung |
|---|---|---|
| Router | `defaultPreloadStaleTime: 0` bei `staleTime: 30 000` ms ⇒ Hover-Preload wird sofort als stale verworfen, jeder Klick fetcht erneut. | Jede Navigation = blank → Spinner → Render. |
| Daten-Lifecycle | 0 von 70 `_authenticated`-Routen nutzen `loader` + `useSuspenseQuery`. 65 Dateien nutzen `useQuery` + `isLoading`, 25 zusätzlich `useEffect+fetch`. | Initialrender wartet auf Mount + Query-Start statt sofortigem Fetch beim Navigations-Intent. |
| Heiße Routen | `pipeline.tsx` (965 LOC, 13 `supabase.from`), `power-dialer.tsx` (15), `index.tsx` (12), `leads.index.tsx` (8) — überwiegend sequentielle Reads, keine `Promise.all`. | 200–600 ms unnötige Wartezeit pro Seitenwechsel. |
| Bundle | `recharts` (≈250 kB) bereits route-split — nur in 4 Routen geladen. 26 Radix-Packages, alle baumgeschüttelt. Keine eagerly geladenen schweren Libs. | Wenig Bundle-Spielraum, Hauptkosten liegen in Daten- und Render-Layer. |
| DB-Indexe | Hot-Tables (`call_*`, `contacts`, `deals`, `tasks`, `telephony_calls`) gut indiziert. Zu prüfen: `analytics_lead_touchpoints`, `analytics_ga4_event_queue`, `ai_usage_log`, `client_errors`, `notifications` (Existenz nur teilweise verifiziert). | Mögliche Seq-Scans auf Analytics/Logging. |
| Render | `LiveCallIntelligencePanel` 1042 LOC, `pipeline.tsx` Kanban-DnD ohne `React.memo` an Karten. | Drag/Drop und Live-Updates triggern Full-Tree-Rerenders. |

## Welle 1 — Router & Hover-Preload (v0.716, ~5 min, 0 Funktionsrisiko)

`src/router.tsx`:
- `defaultPreloadStaleTime: 30_000` (passend zu globalem `staleTime`) ⇒ Hover-Preload zählt als frisch, Navigation rendert sofort.
- `defaultPreload: "intent"` explizit setzen (Default, aber explizit dokumentiert).
- `defaultPendingMinMs: 0`, `defaultPendingMs: 200` (verhindert unnötiges Skeleton bei schnellen Routen).

`Link`-Komponenten der Sidebar erben das automatisch — kein UI-Diff.

**Akzeptanz:** Hover auf Sidebar-Item → DevTools-Netzwerk zeigt Fetch; Klick wechselt ohne weiteren Fetch. Keine zusätzlichen Requests bei Tab-Wechsel.

## Welle 2 — Loader-Migration der heißesten Routen (v0.717, ~45 min, isoliert pro Route)

Migration auf das kanonische Muster `ensureQueryData` + `useSuspenseQuery` für **5 Routen** mit höchster Frequenz:

1. `_authenticated/index.tsx` (Dashboard, 12 Queries) — `Promise.all` im Loader, ein `queryOptions` pro Block.
2. `_authenticated/pipeline.tsx` — `pipelines`, `pipeline_stages`, `deals` parallel im Loader.
3. `_authenticated/leads.index.tsx` — Contact-Liste + Pipeline-Meta parallel.
4. `_authenticated/leads.$id.tsx` — Lead + Deal + Notes + Tasks parallel (Notes/Tasks via `Await` deferred).
5. `_authenticated/power-dialer.tsx` — Kampagnen + zentrale Rufnummer parallel.

Pro Route:
- `errorComponent` + `notFoundComponent` ergänzen (sind Pflicht bei Loader).
- Bestehende `useQuery`-Aufrufe auf `useSuspenseQuery(queryOptions)` umstellen — gleicher Cache-Key, gleiches Verhalten nach Mount.
- Keine Änderung an `useMutation`/Schreibpfaden.

**Akzeptanz:** Direkt nach Navigation ist die Liste sichtbar (kein Spinner-Flash); Refresh zeigt identischen Inhalt; Mutations invalidieren weiter über `queryClient`.

**Risiko-Cap:** Pro Route in eigenem Commit, Rollback einzeln möglich.

## Welle 3 — DB-Indexe & Render (v0.718, ~30 min)

### DB (Migration, additiv `IF NOT EXISTS`)
- Prüfen + ggf. ergänzen:
  - `analytics_lead_touchpoints (organization_id, occurred_at desc)` — Funnel/Attribution-Reports.
  - `analytics_ga4_event_queue (status, scheduled_for)` — Cron-Pickup.
  - `ai_usage_log (organization_id, created_at desc)` — Cost-Dashboards.
  - `client_errors (organization_id, created_at desc)` — Admin-Übersicht.
- Vor jeder `CREATE INDEX`-Migration `EXPLAIN ANALYZE` der jeweiligen Top-Query (read_query), nur tatsächlich genutzte Indexe anlegen.

### Render
- `pipeline.tsx`: Kanban-Karte in `React.memo` mit Custom-Comparator (`id`, `stage_id`, `score`, `updated_at`).
- `LiveCallIntelligencePanel.tsx`: schwere Sub-Panels (Transcript, Coach, Slides) per `React.lazy` + `Suspense` einzeln laden; Live-Snapshot-Listener bleibt aktiv.
- `power-dialer.tsx`: Tab-Inhalte (`CampaignsTab`, `ReportingTab`) per `React.lazy` (Default-Tab bleibt eager).

**Akzeptanz:** React-Devtools Profiler — Drag eines Pipeline-Cards: nur die betroffene Spalte rerendert, nicht das ganze Board. Tab-Wechsel im Power-Dialer ohne sichtbaren Sprung.

## Was bewusst NICHT angepackt wird

- `recharts`-Wechsel (bereits geteilt, kein Hebel).
- Lucide-Migration (per-Icon-Tree-Shaking läuft).
- SSR der `_authenticated`-Routen (bewusst `ssr:false` wegen Auth, siehe Coding-Rules).
- Animations-/Framer-Migration (nicht eingesetzt).
- Bestehende Edge-Function-Latenzen (gehört zu Cloud-Sizing, nicht Code).

## Reihenfolge & Versionen

1. **v0.716 Welle 1** — Router-Preload-Alignment (1 Datei).
2. **v0.717 Welle 2** — Loader-Migration 5 Top-Routen (5 Dateien, jede einzeln verifizierbar).
3. **v0.718 Welle 3** — DB-Indexe (1 Migration nach EXPLAIN) + 3 Memo/Lazy-Edits.

Jede Welle: `APP_VERSION` + `app_versions` + `changelog_entries` in derselben Drehung.

## Messung vorher/nachher

- Nach v0.716: `browser--performance_profile` auf Dashboard, dann Klick auf Pipeline → INP/Long-Tasks vergleichen.
- Nach v0.717: gleiche Messung auf Pipeline → Time-to-Interactive sollte um ~Spinner-Dauer (≈300–700 ms) sinken.
- Nach v0.718: `EXPLAIN ANALYZE` der Funnel-Query vorher/nachher.
