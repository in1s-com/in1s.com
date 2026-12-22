# Changelog

This repository follows [Semantic Versioning](https://semver.org). Each version is published from the in1s platform,
where the theme is developed.

## 1.14.0 - 2026-12-22

- The phone menu fills the screen: large links first, the tools in their own card, and the button held at the foot. The
  menu icon becomes a close icon, and the page behind does not scroll.
- On a phone the header's logo and menu icon line up with the page's content.

## 1.13.2 - 2026-12-18

- A search result with a very long word wraps instead of widening the page on a phone.
- The shorter AI card and full-list row that 1.13.1 describes are in this copy now; 1.13.1 was published without them.

## 1.13.1 - 2026-12-14

- The Features page's AI card and its row in the full list are shorter, in the same voice as the other cards.
- The home page's list of parts says "Agent-ready forms".

## 1.13.0 - 2026-12-14

- The Features page shows sites as ready for AI agents and AI search: a wide card (llms.txt, plain-text pages, forms AI
  agents can fill, agent tools, the agent discovery file, AI content signals) and its own row in the full list.
- The home page's SEO card becomes "SEO and AI search", and the list of parts names llms.txt and forms AI agents can fill.
- When a form's reCAPTCHA v3 check runs for an AI agent in the browser, the agent hears that the form was sent.
- Repeater fields' labels are tied to their inputs.

## 1.12.0 - 2026-12-13

- Feature cards can drop onto their shadow as they scroll in (`scroll_drop`, on for the Features page).
- The agent band's played chat is set up again in a section the theme editor re-renders.

## 1.11.2 - 2026-12-12

- The Features page: a freed place is offered to the next person waiting.

## 1.11.1 - 2026-12-12

- The app tool takes a website address of any number of words, up to 30 characters. One or two words is now only the
  hint under the field, and the `address_long` setting is gone.

## 1.11.0 - 2026-12-12

- New Contact page at `/contact-us`, linked from the main and footer menus: the ways to reach us beside a form, then
  links to the answers people look for most.
- New section `contact` with its form (`forms/contact.json`). It works without a script; with it, a missing answer is
  named beside its field before the form is sent, and a second press of the button is dropped. Once sent, the card says
  so and shows the address the reply goes to.
- New snippets `contact-fields` (the simple field types) and `captcha-field`, and a `forms` group in the translations.
- The privacy policy names the new form.

## 1.10.0 - 2026-12-12

- The app tool asks for the website's address: one or two words, checked as it is typed, with a mark and words for every
  answer. It is optional, and the result shows the address the website got.
- Beside the form, a list of what the website comes with; under the result, what it already has and what it can have,
  with a second Keep button. Each is a list of blocks (`included`, `ready`, `more`) in `tool-store-link`.
- The light along the border of the app tool and of its demo on the home page passes once and stays still
  (`border-light`). The animation it replaces redrew everything inside the border on every frame.

## 1.9.1 - 2026-12-12

- The README links the [Features page](https://in1s.com/features), which is now live.

## 1.9.0 - 2026-12-12

- Websites can take payments into their owner's own Stripe account: the home page and the plans say so, and the terms,
  the privacy policy and the cookie policy say how.
- New Features page at `/features`, linked from the main menu: fourteen cards, each with a small drawing of what it
  describes, then everything else in an index of short names.
- The home page's "What is in the box" band is now eight small cards that lead to it: online store, payments, bookings,
  events, speed, SEO, analytics and languages.
- Two new sections, `feature-cards` (small or large cards, fourteen drawings, no image files and no script) and
  `feature-index`. `feature-rows` stays in the theme for any page.

## 1.8.1 - 2026-12-12

- The icon in the agent band's button has the size every button's icon has.
- On a phone, the marked line of the opening headline is underlined along its words on each line.
- With reduced motion, each step's number stands above its scene, which has room for all of it.

## 1.8.0 - 2026-12-11

- The home page's list of themes names Gather, the new theme for an event: a conference, a festival, a concert series or a meetup.

## 1.7.0 - 2026-12-10

- The home page's list of themes names Haven, the new theme for a business people book a time with.

## 1.6.0 - 2026-12-08

- The app tool sends the browser's time zone, which the website it builds starts in; the "How it works" page and the privacy
  policy say so.
- The label of the menu button shows accented letters as they are.

## 1.5.0 - 2026-12-04

- The tools list leads with its first tool as a wide card: a cover beside the text, a badge and the tool's own button
  text; further tools are cards with the cover on top. A tool's cover is its optional `cover` image, else a drawing.
- The app tool's pages say what it does: it builds a website for your app ("Build a website for your app").
- The footer has a Resources menu (Docs, GitHub) and a GitHub link among the social icons (`social_github`).
- A heading, link or button whose text setting is cleared renders no empty element.

## 1.4.0 - 2026-12-04

- The theme marks the records it shows, so the in1s theme editor can say where their content is edited: each entry
  ({{ entry.in1s_attributes }}), a list page's heading ({{ data_list.in1s_attributes }}), a page's heading
  ({{ route.in1s_attributes }}) and the site's name and contact text ({{ site.in1s_attributes }}). The attributes
  print nothing for visitors, so a visitor's page is unchanged.

## 1.3.0 - 2026-12-01

- The "How it works" page moved under the App to website tool, to /tools/app/how-it-works. The tool's links follow
  the page wherever it lives, instead of naming a path.

## 1.2.0 - 2026-11-29

- A "How it works" page for the App to website tool (/how-app-to-website-works), linked from the tool under the Build
  button and under the progress list.
- The image upload's progress bar is a native `<progress>` element.

## 1.1.0 - 2026-11-28

- Pricing cards redesigned: prices, lists and buttons line up across cards, check marks on every feature, the
  highlighted plan as a dark card with a badge (its label is a section setting) and an accent button.
- The feature rows link to their own documentation pages.
- The footer says the site is built with in1s.
- The terms, privacy and cookie pages are final: dated, with the company's address and every value filled in.

## 1.0.0 - 2026-11-28

The first public release: the theme that runs [in1s.com](https://in1s.com) today.

- The home page: a very large hero, scrolling marquees, a website that builds itself as the page scrolls, the agent
  showcase, the app-link tool demo, figures that count up, feature rows, three steps, pricing from a data list, FAQ
  and a closing call to action.
- Plain pages for long text (terms, privacy, cookies), a tools page and the app-link tool, search and a 404 page.
- The in1s design system: black type and pill buttons on white panels over a soft grey ground, one pink accent,
  Outfit throughout; motion that respects reduced-motion settings.
