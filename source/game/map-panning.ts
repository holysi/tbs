export type MapPosition = { left: number; top: number };

export type MapArea = MapPosition & { width: number; height: number };

export type MapPlacement = {
  position: MapPosition | null;
  centeredProvinceId: string | null;
  revealedProvinceId: string | null;
  onMove: (position: MapPosition) => void;
};

type ViewSize = { width: number; height: number };

const revealMargin = 12;
const dragDistance = 6;

export function centerOn(area: MapArea, view: ViewSize): MapPosition {
  return {
    left: Math.max(0, area.left + area.width / 2 - view.width / 2),
    top: Math.max(0, area.top + area.height / 2 - view.height / 2),
  };
}

function revealAlong(position: number, start: number, length: number, viewLength: number): number {
  const latest = Math.max(0, start - revealMargin);
  const earliest = start + length + revealMargin - viewLength;
  return Math.min(latest, Math.max(position, earliest));
}

export function revealArea(position: MapPosition, area: MapArea, view: ViewSize): MapPosition {
  return {
    left: revealAlong(position.left, area.left, area.width, view.width),
    top: revealAlong(position.top, area.top, area.height, view.height),
  };
}

function findProvinceArea(viewport: HTMLElement, provinceId: string | null): MapArea | null {
  const node = viewport.querySelector<HTMLElement>(`[data-focus-key="province-${provinceId}"]`);
  const canvas = viewport.querySelector<HTMLElement>('.strategy-map-canvas');
  if (node === null || canvas === null) return null;
  return {
    left: canvas.offsetLeft + node.offsetLeft - node.offsetWidth / 2,
    top: canvas.offsetTop + node.offsetTop - node.offsetHeight / 2,
    width: node.offsetWidth,
    height: node.offsetHeight,
  };
}

export function placeMap(shell: HTMLElement, placement: MapPlacement): MapPosition | null {
  const viewport = shell.querySelector<HTMLElement>('.strategy-map-viewport');
  if (viewport === null) return null;
  viewport.addEventListener('scroll', () => {
    placement.onMove({ left: viewport.scrollLeft, top: viewport.scrollTop });
  });
  const position = moveMap(viewport, placement);
  if (position === null) placeAfterShrinking(viewport, placement);
  return position;
}

function placeAfterShrinking(viewport: HTMLElement, placement: MapPlacement): void {
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    if (!viewport.isConnected || moveMap(viewport, placement) !== null) observer.disconnect();
  });
  observer.observe(viewport);
}

function moveMap(viewport: HTMLElement, placement: MapPlacement): MapPosition | null {
  const view = { width: viewport.clientWidth, height: viewport.clientHeight };
  if (viewport.scrollWidth <= view.width && viewport.scrollHeight <= view.height) return null;
  const centeredArea = findProvinceArea(viewport, placement.centeredProvinceId);
  let next = placement.position ?? (centeredArea === null ? { left: 0, top: 0 } : centerOn(centeredArea, view));
  const revealedArea = findProvinceArea(viewport, placement.revealedProvinceId);
  if (revealedArea !== null) next = revealArea(next, revealedArea, view);
  viewport.scrollLeft = next.left;
  viewport.scrollTop = next.top;
  return { left: viewport.scrollLeft, top: viewport.scrollTop };
}

export function enableMapDragging(viewport: HTMLElement): void {
  let start: (MapPosition & { horizontal: number; vertical: number }) | null = null;
  let hasMoved = false;

  function finish(): void {
    start = null;
    viewport.classList.remove('is-dragging');
  }

  viewport.addEventListener('pointerdown', (event) => {
    hasMoved = false;
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    start = {
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
      horizontal: event.clientX,
      vertical: event.clientY,
    };
  });
  viewport.addEventListener('pointermove', (event) => {
    if (start === null) return;
    if (event.buttons === 0) {
      finish();
      return;
    }
    const horizontal = event.clientX - start.horizontal;
    const vertical = event.clientY - start.vertical;
    if (!hasMoved) {
      if (Math.hypot(horizontal, vertical) < dragDistance) return;
      hasMoved = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
    }
    viewport.scrollLeft = start.left - horizontal;
    viewport.scrollTop = start.top - vertical;
  });
  viewport.addEventListener('pointerup', finish);
  viewport.addEventListener('pointercancel', finish);
  viewport.addEventListener(
    'click',
    (event) => {
      if (!hasMoved || event.detail === 0) return;
      hasMoved = false;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
}
