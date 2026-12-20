import type { ElkExtendedEdge, ElkNode, ElkPoint } from 'elkjs/lib/elk-api.js';
import type { FlowGraph, GraphNode } from '../../../core/graph.js';

export type Box = { x: number; y: number; width: number; height: number };
export type LabelBox = {
  label: string;
  labelWidth: number;
  lines: number;
  header: number;
  width: number;
  height: number;
};
export type GraphLayout = {
  boxes: Map<string, Box>;
  labels: Map<string, LabelBox>;
  routes: Map<string, ElkPoint[]>;
  passes: number;
};
export type Layouter = (graph: ElkNode) => Promise<ElkNode>;
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const GRAPH_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '36',
  'elk.spacing.edgeNode': '22',
  'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  'elk.layered.considerModelOrder': 'NODES_AND_EDGES',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.nodePlacement.favorStraightEdges': 'true',
};

export function graphIdentity(graph: FlowGraph) {
  // Geometry depends on topology and titles, not whitespace, payload values,
  // selection or presentation locale. Raw documents are not copied into keys.
  return JSON.stringify([
    graph.nodes.map(({ id, parent, name, type, kind }) => [id, parent, name, type, kind]),
    graph.edges.map(({ id, source, target, kind }) => [id, source, target, kind]),
  ]);
}
function wrapLabel(name: string, limit: number, measure: (text: string) => number) {
  const lines: string[] = [];
  for (const paragraph of name.split(/\r\n?|\n/u)) {
    if (measure(paragraph) <= limit) {
      lines.push(paragraph);
      continue;
    }
    let line = '';
    const append = (text: string) => {
      if (line && measure(line + text) > limit) {
        lines.push(line);
        line = '';
      }
      line += text;
    };
    for (const { segment } of words.segment(paragraph)) {
      for (const part of segment.split(/(?<=[_./\\–—-])/u)) {
        if (measure(part) <= limit) append(part);
        else {
          if (line) lines.push(line);
          line = '';
          for (const { segment: character } of graphemes.segment(part)) append(character);
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

export function graphLabels(
  graph: FlowGraph,
  measure: (text: string, kind: GraphNode['kind']) => number,
) {
  const labels = new Map<string, LabelBox>();
  for (const node of graph.nodes) {
    const structural = node.kind === 'container' || node.kind === 'branch';
    const width = node.kind === 'branch' ? 292 : node.kind === 'container' ? 332 : 220;
    const labelWidth = width - (node.kind === 'container' ? 106 : 80);
    const name =
      node.name ||
      (node.branch === 'true' ? 'True' : node.branch === 'false' ? 'False' : 'Default');
    const lines = wrapLabel(name, labelWidth, (text) => measure(text, node.kind));
    const lineHeight = lines.length * 17;
    const header = structural ? Math.max(node.kind === 'branch' ? 30 : 42, lineHeight + 12) : 0;
    labels.set(node.id, {
      label: lines.join('\n'),
      labelWidth,
      lines: lines.length,
      header,
      width,
      height:
        node.kind === 'branch'
          ? Math.max(130, header + 70)
          : node.kind === 'container'
            ? Math.max(170, header + 100)
            : Math.max(58, lineHeight + 24),
    });
  }
  return labels;
}
function depth(node: GraphNode, byId: Map<string, GraphNode>, branchParents: ReadonlySet<string>) {
  let result = 0;
  let parent = node.parent ? byId.get(node.parent) : undefined;
  while (parent) {
    if (branchParents.has(parent.id)) result++;
    parent = parent.parent ? byId.get(parent.parent) : undefined;
  }
  return result;
}

// The frozen ELK hierarchy/routing contract is retained. Final boxes, including
// empty branches and long titles, are the sole render geometry. The canvas
// adapter draws these exact boxes; it never asks a second engine to auto-size
// compounds or moves boxes after the routes were calculated.
export async function layoutGraph(
  graph: FlowGraph,
  labels: Map<string, LabelBox>,
  layout: Layouter,
): Promise<GraphLayout> {
  if (!graph.nodes.length) return { boxes: new Map(), labels, routes: new Map(), passes: 0 };
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const children = new Map<string, string[]>();
  const groups = new Map<string, string[]>();
  for (const node of graph.nodes) {
    if (!node.parent) continue;
    const list = children.get(node.parent) ?? [];
    list.push(node.id);
    children.set(node.parent, list);
    if (node.kind === 'branch') {
      const siblings = groups.get(node.parent) ?? [];
      siblings.push(node.id);
      groups.set(node.parent, siblings);
    }
  }
  const execution = graph.edges.filter((edge) => edge.kind === 'execution');
  const minimums = new Map<string, number>();
  const branchParents = new Set(groups.keys());
  const budget = Math.min(
    8,
    3 + Math.max(0, ...graph.nodes.map((node) => depth(node, byId, branchParents))),
  );
  function buildNode(node: GraphNode): ElkNode {
    const label = labels.get(node.id) as LabelBox;
    const childIds = children.get(node.id) ?? [];
    const branch = node.kind === 'branch';
    const hasBranches = groups.has(node.id);
    const gap = branch ? 10 : 12;
    const topGap = hasBranches ? 36 : gap;
    const side = branch ? 34 : 54;
    const options: Record<string, string> = {};
    if (node.kind === 'container' || branch) {
      options['elk.padding'] =
        `[top=${label.header + topGap + 2},left=${side + 2},bottom=${gap},right=${side + 2}]`;
      options['elk.contentAlignment'] = 'H_CENTER V_CENTER';
      if (branch || ['Scope', 'Foreach', 'Until'].includes(node.type))
        options['elk.layered.spacing.nodeNodeBetweenLayers'] = '68';
      if (childIds.length) {
        options['elk.nodeSize.constraints'] = 'MINIMUM_SIZE';
        // elkjs 0.9.3 reads compound minima as (height,width), but leaf minima
        // are unrotated. Childless structural nodes use explicit witness sizes.
        options['elk.nodeSize.minimum'] = `(${minimums.get(node.id) ?? 0},${branch ? 292 : 412})`;
      }
    }
    return {
      id: node.id,
      ...(childIds.length
        ? { children: childIds.map((id) => buildNode(byId.get(id) as GraphNode)) }
        : { width: label.width, height: Math.max(label.height, minimums.get(node.id) ?? 0) }),
      ...(Object.keys(options).length ? { layoutOptions: options } : {}),
    };
  }
  let result: ElkNode | null = null;
  let passes = 0;
  for (let pass = 1; pass <= budget; pass++) {
    // ELK mutates its input. A fresh complete tree and edge objects are required
    // on every sibling-height pass; stale coordinates are never reused.
    result = await layout({
      id: 'root',
      children: graph.nodes.filter((node) => !node.parent).map(buildNode),
      edges: execution.map((edge) => ({
        id: edge.id,
        sources: [edge.source],
        targets: [edge.target],
      })),
      layoutOptions: GRAPH_OPTIONS,
    });
    passes = pass;
    const heights = new Map<string, number>();
    const collectHeights = (nodes: ElkNode[]) => {
      for (const node of nodes) {
        heights.set(node.id, node.height ?? 0);
        collectHeights(node.children ?? []);
      }
    };
    collectHeights(result.children ?? []);
    let grew = false;
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      const target = Math.max(...ids.map((id) => heights.get(id) ?? 0));
      for (const id of ids) {
        const actual = heights.get(id) ?? 0;
        const previous = minimums.get(id) ?? 0;
        if (actual < previous - 2) throw Error('ELK did not retain the requested branch minimum.');
        if (target > actual + 2 || (previous > 0 && target > previous + 2)) {
          minimums.set(id, target);
          grew = true;
        }
      }
    }
    if (!grew) break;
    if (pass === budget) throw Error('Nested branch heights did not converge.');
  }
  if (!result) throw Error('ELK returned no layout.');
  const boxes = new Map<string, Box>();
  const routed = new Map<string, { edge: ElkExtendedEdge; container: string }>();
  const collect = (node: ElkNode, origin: ElkPoint) => {
    const position = { x: origin.x + (node.x ?? 0), y: origin.y + (node.y ?? 0) };
    if (node.id !== 'root') {
      if (
        !Number.isFinite(node.width) ||
        !Number.isFinite(node.height) ||
        !node.width ||
        !node.height
      )
        throw Error('ELK returned an invalid node box.');
      boxes.set(node.id, { ...position, width: node.width, height: node.height });
    }
    for (const edge of node.edges ?? []) routed.set(edge.id, { edge, container: node.id });
    for (const child of node.children ?? []) collect(child, position);
  };
  collect(result, { x: 0, y: 0 });
  const routes = new Map<string, ElkPoint[]>();
  for (const edge of execution) {
    const routedEdge = routed.get(edge.id);
    if (!routedEdge?.edge.sections?.length) throw Error('ELK omitted an execution edge route.');
    const points: ElkPoint[] = [];
    for (const section of routedEdge.edge.sections) {
      const container =
        (section as typeof section & { container?: string }).container ??
        (routedEdge.edge as ElkExtendedEdge & { container?: string }).container ??
        routedEdge.container;
      const origin = boxes.get(container) ?? { x: 0, y: 0 };
      for (const point of [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]) {
        const absolute = { x: point.x + origin.x, y: point.y + origin.y };
        const previous = points.at(-1);
        if (!previous || previous.x !== absolute.x || previous.y !== absolute.y)
          points.push(absolute);
      }
    }
    routes.set(edge.id, points);
  }
  return { boxes, labels, routes, passes };
}
