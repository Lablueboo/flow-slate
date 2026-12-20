import { expect, type Page } from '@playwright/test';
import type { Core } from 'cytoscape';

// The pinned library keeps its instance on the host. Read that registry only
// to reach the real public geometry API; the application exports no test hook.
export async function observeGraphs(page: Page) {
  return page.locator('.graph-canvas').evaluateAll((hosts) =>
    hosts
      .filter((host) => host.getBoundingClientRect().width > 0)
      .map((host) => {
        const cy = (host as HTMLElement & { _cyreg?: { cy?: Core } })._cyreg?.cy;
        if (!cy) throw Error('No live Cytoscape instance on a visible graph host.');
        return {
          zoom: cy.zoom(),
          pan: { ...cy.pan() },
          nodes: cy.nodes().map((node) => ({
            id: node.id(),
            parent: node.data('semanticParent') as string | null,
            kind: node.data('kind') as string,
            empty: node.data('empty') === 'yes',
            ghost: node.data('ghost') === 'yes',
            box: {
              x1: node.position('x') - node.outerWidth() / 2,
              y1: node.position('y') - node.outerHeight() / 2,
              x2: node.position('x') + node.outerWidth() / 2,
              y2: node.position('y') + node.outerHeight() / 2,
              w: node.outerWidth(),
              h: node.outerHeight(),
            },
            center: { ...node.position() },
            width: Number(node.data('width')),
            height: Number(node.data('height')),
            border: Number.parseFloat(node.style('border-width')),
            header: Number(node.data('header')),
          })),
          edges: cy.edges().map((edge) => ({
            id: edge.id(),
            grouping: edge.data('grouping') === 'yes',
            arrow: edge.style('target-arrow-shape'),
            pattern: edge.style('line-style'),
            label: edge.style('target-label'),
            points: [edge.sourceEndpoint(), ...(edge.segmentPoints() ?? []), edge.targetEndpoint()],
          })),
        };
      }),
  );
}
export function verifyRenderedGraphs(scenes: Awaited<ReturnType<typeof observeGraphs>>) {
  expect(scenes.length).toBeGreaterThan(0);
  for (const scene of scenes) {
    expect(scene.nodes.length).toBeGreaterThan(0);
    for (const node of scene.nodes) {
      expect(Number.isFinite(node.box.x1 + node.box.y1 + node.box.w + node.box.h)).toBe(true);
      // The renderer supplies content dimensions; borders contribute once on
      // each side. This catches an adapter scaling or box-origin disagreement.
      expect(node.box.w).toBeCloseTo(node.width + node.border, 0);
      expect(node.box.h).toBeCloseTo(node.height + node.border, 0);
      const parent = scene.nodes.find((candidate) => candidate.id === node.parent);
      if (parent) {
        expect(node.box.x1).toBeGreaterThanOrEqual(parent.box.x1 - 1);
        expect(node.box.y1).toBeGreaterThanOrEqual(parent.box.y1 + parent.header - 1);
        expect(node.box.x2).toBeLessThanOrEqual(parent.box.x2 + 1);
        expect(node.box.y2).toBeLessThanOrEqual(parent.box.y2 + 1);
      }
    }
    for (let index = 0; index < scene.nodes.length; index++) {
      const a = scene.nodes[index];
      if (!a) continue;
      for (const b of scene.nodes.slice(index + 1)) {
        if (a.parent !== b.parent) continue;
        const width = Math.min(a.box.x2, b.box.x2) - Math.max(a.box.x1, b.box.x1);
        const height = Math.min(a.box.y2, b.box.y2) - Math.max(a.box.y1, b.box.y1);
        expect(width <= 1 || height <= 1, `Rendered siblings overlap: ${a.id} / ${b.id}`).toBe(
          true,
        );
        if (a.kind === 'branch' && b.kind === 'branch')
          expect(Math.abs(a.box.h - b.box.h)).toBeLessThanOrEqual(2);
      }
    }
    expect(scene.edges.length).toBeGreaterThan(0);
    for (const edge of scene.edges) {
      if (edge.grouping) expect(edge.arrow).toBe('none');
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
      for (let index = 1; index < edge.points.length; index++) {
        const a = edge.points[index - 1];
        const b = edge.points[index];
        expect(a && b, `Missing drawn route: ${edge.id}`).toBeTruthy();
        if (!a || !b) continue;
        expect(Number.isFinite(a.x + a.y + b.x + b.y)).toBe(true);
        expect(
          Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5,
          `Rendered route is not orthogonal: ${edge.id}`,
        ).toBe(true);
      }
    }
  }
  if (scenes.length === 2) {
    expect(scenes[0]?.zoom).toBeCloseTo(scenes[1]?.zoom ?? 0, 6);
    expect(scenes[0]?.pan).toEqual(scenes[1]?.pan);
    expect(scenes[0]?.nodes.map(({ id, box }) => ({ id, box }))).toEqual(
      scenes[1]?.nodes.map(({ id, box }) => ({ id, box })),
    );
  }
}
export function headerPoint(scene: Awaited<ReturnType<typeof observeGraphs>>[number], id: string) {
  const node = scene.nodes.find((candidate) => candidate.id === id);
  if (!node) throw Error(`Missing anchor node ${id}`);
  return {
    zoom: scene.zoom,
    x: node.center.x * scene.zoom + scene.pan.x,
    y:
      (node.center.y - (node.height + node.border) / 2 + node.header / 2) * scene.zoom +
      scene.pan.y,
  };
}
