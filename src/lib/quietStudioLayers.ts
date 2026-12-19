import { repositionLayersForAspect, type AspectRatio, type TextLayer } from '../../lib/textTemplates';

/**
 * Quick Studio keeps full 1080px-reference font and spacing sizes when the
 * canvas switches to 16:9. Only placement moves; the shared reposition helper
 * still scales fonts for every other template.
 */
export function restoreLayerSizes(moved: TextLayer[], source: TextLayer[]): TextLayer[] {
  const byId = new Map(source.map(l => [l.id, l]));
  return moved.map(l => {
    const src = byId.get(l.id);
    if (!src) return l;
    return {
      ...l,
      fontSize: src.fontSize,
      letterSpacing: src.letterSpacing,
      background: {
        ...l.background,
        paddingX: src.background.paddingX,
        paddingY: src.background.paddingY,
        radius: src.background.radius,
        borderWidth: src.background.borderWidth,
      },
      shadow: {
        ...l.shadow,
        blur: src.shadow.blur,
        offsetX: src.shadow.offsetX,
        offsetY: src.shadow.offsetY,
      },
      outline: { ...l.outline, width: src.outline.width },
    };
  });
}

export function repositionQuietLayers(layers: TextLayer[], from: AspectRatio | undefined, to: AspectRatio): TextLayer[] {
  return restoreLayerSizes(repositionLayersForAspect(layers, from, to), layers);
}
