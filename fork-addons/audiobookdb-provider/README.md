# AudiobookDB add-on

Fork-only. A small service that answers Athenaeum's metadata searches from
[AudiobookDB](https://audiobookdb.org), the community audiobook database from the maker of AudNexus.
It speaks BookOrbit's external metadata provider contract
([docs/BUILDING_METADATA_PROVIDERS.md](../../docs/BUILDING_METADATA_PROVIDERS.md)), so nothing in the
server or client changes, and it is off until an admin adds it.

Data from [AudiobookDB](https://audiobookdb.org). Every match links back to its AudiobookDB page.

## What it fills

One match per **release** (a recording of a book), because a release is what an audiobook file is:
its narrators, publisher and date belong to that recording.

| Field rule             | From                                         |
| ---------------------- | -------------------------------------------- |
| Title, subtitle        | The book                                     |
| Description            | The book, as plain text                      |
| Authors                | The book's Author credits                    |
| Narrators              | The release's Narrator credits               |
| Publisher              | The release (the credited name)              |
| Published year         | The release date                             |
| Language               | The release language (common languages only) |
| Series name and number | The book's series and position               |
| Genres                 | The book's genres                            |
| Audiobook cover        | The release cover, else the book cover       |

It does not fill ISBNs, page counts, ratings, durations or ebook covers. AudiobookDB only shows
ASINs and ISBNs to signed-in callers, and its terms do not cover third-party ratings.

Provider key: `audiobookdb` (permanent). Ids are AudiobookDB release ids.

## Run it

Add it to the same Compose stack as Athenaeum, so the two share a network. No ports or volumes:

```yaml
services:
  audiobookdb:
    image: ghcr.io/dustjacketghost/athenaeum-audiobookdb-provider:latest
    restart: unless-stopped
    environment:
      # Optional. A free key from https://audiobookdb.org/settings/api-key (needs an account).
      AUDIOBOOKDB_API_KEY: ''
```

Then in Athenaeum: **Settings > Metadata > Providers > External > Add provider**, address
`http://audiobookdb:8080`, turn on **Allow private address**, set the timeout to 20 seconds, **Save**,
**Test**, and turn it on. Add it to the field rules you want it to fill (for example Narrators), or
choose **Use in field rules**.

| Variable              | Default                           | What it does                                                         |
| --------------------- | --------------------------------- | -------------------------------------------------------------------- |
| `AUDIOBOOKDB_API_KEY` | none                              | AudiobookDB API key. Without one, calls are anonymous                |
| `AUDIOBOOKDB_CONTACT` | the fork's GitHub URL             | Contact put in the User-Agent, which AudiobookDB asks keyed apps for |
| `PORT`                | `8080`                            | Port to listen on                                                    |
| `AUDIOBOOKDB_API_URL` | `https://api.audiobookdb.org/api` | AudiobookDB API address                                              |

The key can also be entered in Athenaeum's **Authorization header** field for the provider, as
`Bearer <key>`; a header from Athenaeum wins over the variable.

## Limits

- Anonymous: 5 requests a second and about 10,500 units a day. A search costs 3 units plus 1 per
  book opened (at most 5), and a refresh by stored id costs 2. A free key allows 10 requests a
  second with about the same daily allowance; AudiobookDB offers higher tiers on request.
- When AudiobookDB says to slow down, the add-on answers `429` with the wait, and Athenaeum backs
  off.
- Calls to AudiobookDB are spaced at least 260 ms apart.

## What it sends to AudiobookDB

The title and first author of each audiobook Athenaeum asks about, and the release ids it stored
before. Logs record the path and status, never titles or keys.

## Terms

AudiobookDB allows personal, non-commercial use of its API and asks that apps credit it and link to
audiobookdb.org. Its license does not cover cover art or descriptions, which stay with their rights
holders. See https://audiobookdb.org/terms.

## Develop

Node 22.18 or newer runs the TypeScript directly; there is no build step.

```bash
npm ci
npm test
npm run typecheck
npm start
```

The samples in `test/testdata` are made up from AudiobookDB's documented field names, not captured
answers.
