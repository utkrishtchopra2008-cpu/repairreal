# RepairPassport

**Understand your product. Find the fault. Connect with repair.**

A web app with four connected sections that share one selected product:

1. **Explore Product**: identify a product (brand, model, variant or "unknown variant") and inspect an interactive schematic of its components.
2. **Understand a Problem**: a guided assessment (description, error code, optional photo, follow-up questions) that returns ordered *possible* causes, each linked to a component.
3. **Find Repair Help**: public repair listings near a locality or, only if you click, your location.
4. **Product Passport**: a private record per product: documents, service history, quote comparison and ownership transfer.

## Stack

- `web/`: Vite + React + TypeScript single-page app.
- `supabase/`: Postgres schema with Row Level Security, a private Storage bucket, and two Edge Functions (`assess`, `repair-shops`).
- `supabase/functions/_shared/`: code shared by the web app and the functions (component catalog, API types).

## Live vs demo

| Feature | Live | Without keys / when a source fails |
|---|---|---|
| Accounts, passports, documents, history, quotes, transfers | Supabase | Needs Supabase; nothing is faked |
| Component explorer | Curated catalog (one supported model: Bosch WAN28281GB), schematic diagram, sources cited | Other models show "Detailed component information unavailable for this model." |
| Problem assessment | Claude (`claude-opus-5-5`) via the `assess` function | Three fixtures (no drain, no spin, vibration), only when you choose them, always labelled "Demo fixture, not AI" |
| Repair listings | OpenStreetMap (Nominatim + Overpass) and TinyFish search/agent | Failures are shown per source. Fictional demo listings only on request, labelled "fictional" |

No listing is presented as verified. Every card shows its source, retrieval date and "Contact to confirm service and parts availability."

## Setup

### 1. Supabase project

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
npx supabase functions deploy assess repair-shops
```

In the Supabase dashboard, set Auth > URL configuration (site URL and redirect URLs) to your web origin.

### 2. Server secrets (never in `web/`)

Copy `supabase/functions/.env.example` to `supabase/functions/.env`, fill in your keys, then:

```bash
npx supabase secrets set --env-file supabase/functions/.env
```

`ANTHROPIC_API_KEY` enables live assessment and `TINYFISH_API_KEY` enables TinyFish search and enrichment. Both are optional. Set `ALLOWED_ORIGINS` to your web origin(s) in production.

### 3. Web app

Copy `web/.env.example` to `web/.env.local` and set the project URL and **publishable** (anon) key only. Never put a service-role or third-party key in a `VITE_` variable.

```bash
npm --prefix web install
npm --prefix web run dev
```

### Local development

```bash
npx supabase start
npx supabase functions serve
```

`npx supabase status` prints the local URL and publishable key for `web/.env.local`.

## Build and deploy

```bash
npm --prefix web run build
```

The output goes to `web/dist`. `firebase.json` serves it as a single-page app. It names no Firebase project, so choose one yourself (`firebase use --add`) before running `firebase deploy --only hosting`.

## Tests

The backend test creates throwaway `@example.test` users. Run it only against a local or test project:

```bash
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=<key> npm --prefix web run test:backend
```

It checks RLS isolation, private storage, quote totals, recipient-bound transfers, revocation, buyer-summary restrictions and ownership handover.

## Security notes

- Ownership comes from `auth.uid()`; the client never supplies it. A trigger blocks direct `owner_id` changes.
- Transfer tokens are returned once; only their SHA-256 hash is stored. Acceptance requires the signed-in email to match the recipient.
- The buyer summary is a `SECURITY DEFINER` function that returns only product identity, completed repairs (date, work, parts) and document counts.
- Documents live in a private bucket and are opened with 2-minute signed URLs.
- Location is requested only when you click "Use my location". Searches go to this app's server, not to repair shops.
- The `assess` function accepts only catalog component ids and strips percentages from model output.

## Data sources

- Bosch WAN28281GB specification sheet: https://media3.bosch-home.com/Documents/specsheet/en-GB/WAN28281GB.pdf
- Bosch product page: https://www.bosch-home.co.uk/en/product/WAN28281GB
- Map data © OpenStreetMap contributors (ODbL).
