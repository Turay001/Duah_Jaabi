# Screenshot Match

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ef95a3d5-3f21-4f20-b829-03372f33d95a).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Performance budget (measured)

Measured with `python scripts/perf-budget.py` against the production build
(`.output/public` + `.output/server/index.mjs`) in Chromium emulating Moto G4,
Fast 3G (1.6 Mbps down, 150 ms RTT) and 4× CPU throttling, cache disabled,
360px viewport:

| Route       |  First-load transfer |       LCP | Route-specific JS (gzip) |
| ----------- | -------------------: | --------: | -----------------------: |
| `/` (Home)  | 151,445 B (147.9 KB) | 2370.9 ms |             0 B (0.0 KB) |
| `/register` | 151,375 B (147.8 KB) | 1047.0 ms |         4,380 B (4.3 KB) |

Budgets enforced by CI: first load < 150 KB transferred, LCP < 3 s, route-specific
JS < 70 KB gzip, no web fonts, WebP content images, no `og:image`/`twitter:image`.
