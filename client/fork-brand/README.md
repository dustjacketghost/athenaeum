# Fork branding: Athenaeum

The fork shows the app as **Athenaeum** with Hads' temple logo, to match the Athenaeum Android app.

The source keeps upstream's BookOrbit name so the twice-weekly upstream merges stay clean. The
Dockerfile runs `rebrand.mjs` on the build's copy of `client/` just before `vite build`. It:

- swaps the name in every locale catalog (values only, never keys), keeping phrases that name
  real outside things (BookOrbit Guides, the BookOrbit KOReader plugin, the official BookOrbit
  apps) and the attribution that ADDITIONAL_TERMS.md requires;
- adds the "modified version of BookOrbit" notice, with the build date, to About;
- renames the tab title, the installed-app name and the sign-in and sidebar wordmarks. Both
  names are set like the Android app's "ATHENAEUM": light, widely spaced capitals in Roboto
  (`public/fonts/roboto-latin.woff2`, SIL OFL, loaded by `fork-brand.css` under the name
  "Athenaeum Wordmark");
- puts the transparent temple logo (`public/athenaeum-sidebar-logo.png`: temple, crescent moon,
  laurels and open book) in the sidebar in place of upstream's galaxy wordmark;
- puts Hads' picture (`public/athenaeum-sign-in.webp`) behind the sign-in pages in place of
  upstream's drawn galaxy (dimmed in dark mode), with the form on a card so it stays readable, and
  drops upstream's galaxy `favicon.svg` link so the temple favicon shows;
- copies the icons in `public/` over `client/public/`.

Icons: Hads' temple logo (temple, crescent moon, laurels, open book) is the sidebar logo
(`athenaeum-sidebar-logo.png`, 256 px; PNG so the offline cache, which skips WebP, keeps it) and the browser-tab icon (`favicon.ico` and
`pwa-icon-source.svg`, a 64 px PNG inside an SVG), all on a transparent background. Home-screen
icons use the Athenaeum Android app's default Twilight purple painting of the same temple
(`scripts/stacks/icon_art/twilight_purple.png` in the app repo), cropped inside its rounded
corners; the maskable icon shrinks it to 80% over a blurred copy so Android's circle crop keeps
the laurels.

`rebrand.spec.mjs` runs with the client tests and fails when an upstream change moves something
the script edits. To see the renamed app locally, run `node client/fork-brand/rebrand.mjs client`,
then `git checkout -- client` to undo it before committing.
