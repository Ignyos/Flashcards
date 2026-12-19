# Vendored third-party libraries

Third-party browser libraries are committed here rather than loaded from a CDN so
the app boots offline, CI runs are deterministic, and no external script can be
swapped underneath users. Each library lives in its own folder with its upstream
LICENSE.

| Library | Version | Files | Loaded by |
| --- | --- | --- | --- |
| [Quill](https://quilljs.com/) | 1.3.6 | `quill/quill.min.js`, `quill/quill.snow.css` | `loadQuill()` in `scripts/helpers.js`, on demand when a card editor opens |

## Updating a library

1. Download the new release files (minified JS and any CSS) and replace the files
   in the library's folder. Strip a trailing `//# sourceMappingURL=` comment if the
   map is not vendored too.
2. Update the LICENSE file if upstream changed it.
3. Update the version in the table above.
4. Run `npm test` and manually exercise the feature that uses the library.

Do not reintroduce CDN `<script>` or `<link>` tags in `index.html`. Load libraries
on demand with `loadAsset()` / a dedicated `loadX()` helper so pages that do not
need them never download them.
