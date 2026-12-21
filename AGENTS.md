<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

- A meta diária inteligente aprende os dias habituais de trabalho com oito datas ativas nos 56 dias anteriores; sem histórico suficiente, usa todos os dias restantes para evitar suposições frágeis.
- Goal performance analysis must isolate civil months and use only completed earlier months for historical comparisons, preventing rollover carryover.
- Treat client-disconnected SSR requests as expected aborts and never promote them to fatal runtime screens or error telemetry.
- A persistência offline do cache é agrupada antes da gravação no IndexedDB para reduzir trabalho na interface móvel sem perder dados.
- External GPS ingestion uses per-device opaque bearer tokens stored only as SHA-256 hashes; only newer captured readings replace device state.
- Persist completed work journeys independently of delivery rows; use shared interval-based operation-time calculations for all time and hourly indicators to avoid overlapping routes or month-boundary double counting.
- Clip unfinished route clocks to recorded journey intervals; an open delivery alone must not create work time before a shift, after its finish, or between shifts. Preserve completed historical records separately.
- Store pause intervals with their work journey and use shared pause controls; explicit pauses remain in elapsed journey time but are excluded from delivery and unassigned time to keep every module consistent.
- Configure the work vehicle through the shared shell using profiles.vehicle, and use that same account field for branded loading icons; one persisted choice keeps all modules and devices consistent.
- Automatically establish each delivery GPS baseline only after account-scoped drafts are restored; use the current journey distance, preserve the ongoing segment and reset after saving to prevent cross-delivery carryover.
- Preserve reviewed delivery kilometres in every entry mode; historical corrections update the stored distance only after confirmation so all metrics use the same value.
- Use the shared calendar-week range helper in preset and delivery-history filters so all weekly consumers apply identical boundaries.
- Delivery history loads incrementally with a guarded intersection observer and uses native offscreen rendering containment instead of unmounting records, preserving route drafts and keyboard focus.
- Reports share one financial overview and separate on-demand detail tabs; reuse the existing operation-time result and show application summary totals only for a specific selection to avoid duplicate calculations and indicators.
- The server error page retries automatically with backoff (counter in sessionStorage, cleared when the app boots) so transient server wake-ups recover without user action.
- Single-record mutations use the shared scoped insert-cache lifecycle; replace or remove only that mutation's draft so paginated history, concurrent saves and account changes remain consistent.
