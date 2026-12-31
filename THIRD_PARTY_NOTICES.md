# Third-party notices

The root MIT License applies to original OnunSpace code. It does not change the licenses or ownership of dependencies, fonts, logos, screenshots, or other media.

## Projetos de origem

- **OnunSpace** (https://github.com/onunbeai/OnunSpace), MIT: base do servidor, canvas, motion e MCP. A licença original está em [LICENSE](LICENSE).
- **OpenStudio** (https://github.com/code-with-antonio/open-studio), MIT, © 2026 Antonio Erdeljac: opções de cinema e movimentos em `src/features/studio/options.ts`, imagens em `public/arte/` (menos os clipes e quadros de `movimentos/`, gerados para este projeto; `general.jpg` é do OpenStudio) e referência de paleta. Texto em [licencas/OpenStudio.txt](licencas/OpenStudio.txt).
- **Electron** (https://github.com/electron/electron), **electron-builder** e **electron-updater** (https://github.com/electron-userland/electron-builder), MIT: aplicativo e instalador do Windows. As licenças do Electron e do Chromium vão junto na pasta instalada.
- **genmedia-mcp** (https://github.com/Hikhakk/genmedia-mcp), MIT: referência para o formato da estimativa de custo.

O StareLore Studio não tem vínculo com Higgsfield, Magnific, Onun ou OpenStudio.

## Dependencies

Package names and resolved versions are recorded in `package.json` and `package-lock.json`. Their upstream licenses apply, including React, Vite, Playwright, GSAP, the MCP SDK, Radix UI, Keyline Icons, and other dependencies. Chromium and FFmpeg are external runtime dependencies with their own licenses and distribution requirements; they are not relicensed by this repository.

## Marca e fonte

O nome, a logo e o olho Starelore pertencem à Starelore e não são cobertos pela licença MIT. A fonte Archivo usa a SIL Open Font License ([texto](public/assets/ARCHIVO-OFL.txt)).

## Marks and artwork

Onun names, logos, the README cover, and the bundled onboarding reference are Onun brand/media assets. Their inclusion does not grant a trademark license or represent a change in ownership. The cover is the artwork supplied for this repository; the onboarding image's provenance is documented in [src/assets/README.md](src/assets/README.md).

AI-provider logos identify their respective providers and remain the property of their owners. See [provider-logo-sources.md](docs/provider-logo-sources.md) for source records. OnunSpace is not affiliated with or endorsed by those providers, Magnific, or Freepik.

The Brazilian and US flags come from `flag-icons`; their existing [MIT license](public/assets/flags/LICENSE) and [provenance record](public/assets/flags/PROVENANCE.md) are retained.

## Fonts

The public source distribution uses Inter regular/medium and Fragment Mono, under the SIL Open Font License 1.1. Their license texts are included beside the font files:

- [Inter license](public/assets/INTER-LICENSE.txt); original files from the [official Inter repository](https://github.com/rsms/inter/tree/master/docs/font-files).
- [Fragment Mono license](public/assets/FRAGMENT-MONO-OFL.txt); original file from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/fragmentmono).

The original proprietary Roobert binaries are excluded from this public distribution. Screenshots supplied for the README may show the original brand typography; the standalone public editor uses Inter.
