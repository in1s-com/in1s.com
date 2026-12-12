<div align="center">

# in1s.com

**The Liquid theme behind [in1s.com](https://in1s.com), the website platform for AI agents.**

[Live site](https://in1s.com) · [Install](#install) · [Theme docs](https://docs.in1s.com/docs/theme-development) · [Changelog](CHANGELOG.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
[![Built for in1s](https://img.shields.io/badge/built%20for-in1s-ff8fe3.svg)](https://in1s.com)
[![Liquid](https://img.shields.io/badge/Liquid-theme-black.svg)](https://docs.in1s.com/docs/theme-structure)

<br>

<img src=".github/images/hero.webp" alt="The in1s.com home page on a desktop and a phone: the headline Build with AI. Own your website. Manage it with any AI agent., two buttons, and a black marquee of kinds of site" width="100%">

</div>

<br>

This is the exact theme [in1s.com](https://in1s.com) runs on: a marketing site built on in1s, with in1s. It is
published as a showcase of what an in1s theme can do: large kinetic type, scroll-driven stories, live product
demos and data-driven pricing, with no front-end framework.

> [!NOTE]
> The in1s name and logo are trademarks and are **not** covered by the licence. Read
> [Using this theme](#using-this-theme) before you build on it.

## What's on the page

<img src=".github/images/agent.webp" alt="The agent section: a chat asks to build a website for a bakery with a menu and a contact form, beside a browser preview of the bakery site, over four cards: 230+ tools, one-click connect, you stay in charge, open agent skills" width="100%">

| Section | What it does |
|---|---|
| `big-hero` | A headline in stacked lines (solid, outlined, highlighted), buttons and a note with a moving orb |
| `marquee` | Bands of words that scroll on their own, tilted or flat, black or pink |
| `build-story` | A pinned band in which a drawn website builds itself as the page scrolls |
| `agent-showcase` | A chat beside a live preview: an agent building a site, step by step |
| `tool-showcase` | The app-link tool shown working: a store link becomes a website |
| `stat-cards` | Big numbers that count up when shown |
| `feature-cards` | Cards that draw a feature instead of describing it: eight small ones on the home page, fourteen large ones on the [Features page](https://in1s.com/features) |
| `feature-index` | Ruled rows, an area's name beside a list of short names |
| `steps`, `card-grid`, `faq`, `rich-text` | The plainer building blocks |
| `pricing` | One card per plan, read from the **Pricing** data list |
| `pipeline`, `engine-chapter`, `cta-band` | The How it works page: the process line, one explainer chapter per stage, the closing band |
| `contact` | The Contact page: the ways to reach us beside a form that says in its place when the message was sent |
| `feature-rows` | Full-width rows that fill with pink on hover; not on the site today, ready for any page |
| `main-route`, `main-tools`, `tool-store-link`, `main-search`, `main-404` | Legal pages, the tools page, the app-link tool, search and not found |

<img src=".github/images/tool.webp" alt="The app-link tool section on black: Paste a link. Get a website., with the tool's form beside a browser preview" width="100%">

<img src=".github/images/features.webp" alt="The Features page: cards for speed, search engines, an online store, payments, bookings and events, each with a small drawing such as a search result, a cart, a list of times and a ticket with a code" width="100%">

The drawings are plain HTML, CSS and inline SVG in `snippets/feature-art.liquid`: no image files and no script. One markup
serves both card sizes, its words are translations (apart from the languages' own names, the times and the code), and all
of it is hidden from screen readers, which hear the card's title and sentence instead.

## Design

- **The in1s design system:** black type and black pill buttons on white panels over a soft grey ground, one pink
  accent, Outfit throughout, 28px panel corners.
- **Motion with care:** the scroll stories, marquees, count-ups and border lights all honour
  `prefers-reduced-motion`.
- **No framework:** plain Liquid, CSS and small scripts. The moving orbs are a port of
  [Thinking Orbs](THIRD_PARTY_NOTICES.md) without React.

<img src=".github/images/pricing.webp" alt="The pricing section: Free, Pro at 19 dollars a month (highlighted in pink) and Business at 49 dollars a month" width="100%">

## Install

Download the ZIP (**Code → Download ZIP**, or the ZIP of a
[release](https://github.com/in1s-com/in1s.com/releases)), then in an in1s website's panel open **Themes**, click
**Import theme** and pick the file. The download holds only the theme's folders, so it imports as it is. See
[Manage themes](https://docs.in1s.com/docs/manage-themes).

## Using this theme

- **The code is MIT licensed.** Learn from it, copy a section, or start your own theme from it.
- **The brand is not.** The in1s name, logo and favicons (`assets/in1s-logo.svg`, `assets/in1s-favicon.svg`,
  `assets/favicon.ico`, `assets/apple-touch-icon.png`) are trademarks of Evolution Key for Information Technology
  Inc. Replace them, and the sample text, with your own.
- **The legal pages are in1s's own.** `templates/route.terms.json`, `route.policy.json` and `route.cookies.json`
  are in1s's terms, privacy and cookie text, not a template for yours.
- **The tools call in1s.com.** The app-link tool (`tool-store-link`) talks to in1s.com's own service, so on another
  site it renders but does not build websites.

## What's inside

```
layout/        theme.liquid, password.liquid
sections/      the home, Features and Contact page sections, the header and footer groups, legal pages, tools, search, 404
blocks/        heading, text, button, image and group blocks
snippets/      fonts, icons, feature drawings, SEO tags, structured data, the language switcher
templates/     home, route pages, the tools list and entry, search, 404
assets/        base.css and base.js, the section styles and scripts, the in1s logo, LICENSE.txt
config/        theme settings and the in1s style
locales/       English text and the theme editor's labels
data-lists/    Tools and Pricing, with their entries
forms/         the contact form
routes/        features, contact-us, terms, policy, cookies, and How it works (under the tools list's App entry: /tools/app/how-it-works)
link-lists/    the main and footer menus
```

New to in1s themes? Start with [Theme structure](https://docs.in1s.com/docs/theme-structure), then
[Liquid objects](https://docs.in1s.com/docs/liquid-objects), [tags](https://docs.in1s.com/docs/liquid-tags) and
[filters](https://docs.in1s.com/docs/liquid-filters). An AI agent can work on in1s themes too: see the
[in1s skills](https://github.com/in1s-com/skills).

## Contributing

The theme is developed inside the in1s platform and published here with each release, so this repository is a
mirror. Bug reports and ideas are welcome in [Issues](https://github.com/in1s-com/in1s.com/issues). Pull requests
are read and credited, and a change we accept is applied upstream, then arrives here with the next release.

## License

The code is [MIT](LICENSE) licensed, © 2026 Evolution Key for Information Technology Inc. (in1s). The in1s name, logo
and brand are not licensed; see [Using this theme](#using-this-theme). Third-party code: see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Both licences also ship inside the theme as `assets/LICENSE.txt`.

<div align="center">
<br>
<sub>Made by <a href="https://in1s.com">in1s</a> · build with AI, own your website</sub>
</div>
