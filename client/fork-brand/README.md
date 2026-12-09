# Fork branding: Athenaeum

The fork shows the app as **Athenaeum** with a gold library seal, to match the Athenaeum Android app.

The source keeps upstream's BookOrbit name so the twice-weekly upstream merges stay clean. The
Dockerfile runs `rebrand.mjs` on the build's copy of `client/` just before `vite build`. It:

- swaps the name in every locale catalog (values only, never keys), keeping phrases that name
  real outside things (BookOrbit Guides, the BookOrbit KOReader plugin, the official BookOrbit
  apps) and the attribution that ADDITIONAL_TERMS.md requires;
- adds the "modified version of BookOrbit" notice, with the build date, to About;
- renames the tab title, the installed-app name and the sign-in and sidebar wordmarks. The
  sign-in name uses Fleur De Leah (`public/fonts`, SIL OFL, loaded by `fork-brand.css`);
  the sidebar name uses the interface font chosen in Appearance;
- puts the transparent temple logo (`public/athenaeum-sidebar-logo.webp`: temple, crescent moon,
  laurels and open book) in the sidebar in place of the colored tile;
- puts Hads' picture (`public/athenaeum-sign-in.webp`) behind the sign-in pages in place of the
  endpaper patterns (dimmed in dark mode) and hides the pattern picker;
- copies the icons in `public/` over `client/public/`.

Icons: the sidebar shows Hads' temple logo on a transparent background (256 px WebP, shown at
36 px). The browser-tab icon is a simplified seal (rings, laurel, book, star) on a transparent
background. Home-screen icons use the app's full seal on oxblood, since phones
need a solid background there. The full seal comes from the Athenaeum app repo
(`scripts/stacks/athenaeum_seal.svg`).

`rebrand.spec.mjs` runs with the client tests and fails when an upstream change moves something
the script edits. To see the renamed app locally, run `node client/fork-brand/rebrand.mjs client`,
then `git checkout -- client` to undo it before committing.
