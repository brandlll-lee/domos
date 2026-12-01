# Domos website

The public website runs at https://trydomos.app.
It supports English and Simplified Chinese.
Release download links live in `src/release.ts`.

## Develop and test

Run these commands from the repository root:

```sh
pnpm --filter @domos/site dev
pnpm --filter @domos/site build
pnpm --filter @domos/site test
```

The local address is `http://127.0.0.1:4180`.
The build writes static files to `apps/site/dist`.
Browser tests use Google Chrome.

## Product demonstrations

The main product window renders the Web client with sample data.
Visitors can switch Bots, send sample messages and inspect results.
Drafts and answers stay in the browser. Tasks do not call model services.
Browser and desktop viewers use sample frames. Credential input is discarded.

The seven feature tabs play recordings of the same product components.
They load one video at a time and release it when the scene changes.
Playback pauses offscreen and in hidden tabs.
Reduced motion shows the first frame.
Each scene has English, Chinese, desktop and mobile recordings.

To record the feature videos, start the local preview, install FFmpeg and run:

```sh
node apps/site/scripts/capture-tours.mjs /path/to/agent-browser
```

The script writes videos and covers to `public/tours`.
Append clip names, such as `en-desktop-agents`, to record selected clips.
Regenerate the browser and desktop sample frames with:

```sh
node apps/site/scripts/capture-viewers.mjs
```

The character row and badge motion pause offscreen and in hidden tabs.
Both honor reduced motion. The component license is in
`public/react-bits-license.txt`.

## Deploy

Build and run the browser tests first.
Use the authenticated Cloudflare CLI from `apps/site`:

```sh
cf deploy ./dist
```

`cloudflare.config.ts` maps the static site to `trydomos.app` and
`www.trydomos.app`. Keep credentials in the CLI's local credential store.
