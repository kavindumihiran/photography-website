# Photography website

Photographs of ordinary days, with a few words behind each one.

## Add a photo

1. Put the file in `originals/`. Give it a good name first: `after-the-rain.jpg` becomes the address `/photo/after-the-rain/`. This folder stays on your PC and is never published.
2. Run `python photos.py add`.
3. Open the new file in `content/photos/` and write the title and words. Leave a blank line between paragraphs.
4. Run `python photos.py preview` and open the address it shows. Refresh the page after each change.
5. Run `python photos.py publish`.

When the first sentence of the words is short (80 characters or fewer), it may also appear in the gallery as a paper slip. A photo with words also shows a paper edge behind it in the gallery, so visitors know to turn it over.

`alt` describes the picture for people who cannot see it. Photos appear newest first, by `added`; change that date to move one. If you replace an original, run `python photos.py add --redo`.

To remove a photo, delete its file in `content/photos/` and its three files in `images/`, and take it out of `originals/`.

## Change the other parts

- **Name, tagline, contact links:** `site.yaml`
- **Series:** `content/series.yaml`, then write the short name after `series:` in a photo's file. A series appears once it has a photo.
- **About:** `content/about.md`. For a portrait, put `portrait.jpg` in `originals/` and run `add`.

## Going online

Once, the owner of the repo opens **Settings > Pages** on GitHub and sets **Source** to **GitHub Actions**. After that every `publish`, and every edit made on GitHub, updates the site.

## First time on a new PC

`pip install -r requirements.txt`
