import type { Html } from 'effect/ui/html'

declare const __ACID_PAL_LOGO__: string

// A single, self-contained nameplate for every Effect Knobs panel.
export function Brand<M>(h: Html.H<M>, section: string, edition = '') {
  return h.h1.attr('class', 'brand').children(
    h.img.attrs({
      class: 'imprint',
      src: __ACID_PAL_LOGO__,
      alt: 'ACID PAL',
      width: '2171',
      height: '724',
      draggable: 'false',
    }),
    h.span.attr('class', 'edition').children(
      section,
      h.span.attr('class', 'model').children(
        h.span.attr('class', 'catalog').children(edition ? 'AP–001 / ' : 'AP–001'),
        edition,
      ),
    ),
  )
}
