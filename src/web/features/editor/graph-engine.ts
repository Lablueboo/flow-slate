import ELK from 'elkjs/lib/elk-api.js';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import type { FlowGraph } from '../../../core/graph.js';
import { type GraphLayout, graphLabels, layoutGraph } from './graph-layout.js';

// One editor-owned scheduler. Identical pending requests share work; obsolete
// requests terminate their actual worker. Only three expanded baselines are
// retained (FIFO); collapse variants have no persistent cache.
export class GraphEngine {
  private readonly expanded = new Map<string, GraphLayout>();
  private current: { key: string; value: GraphLayout } | null = null;
  private pending: { key: string; promise: Promise<GraphLayout>; cancel: () => void } | null = null;

  request(key: string, graph: FlowGraph, expanded: boolean): Promise<GraphLayout> {
    if (this.pending?.key === key) return this.pending.promise;
    if (this.current?.key === key) {
      this.pending?.cancel();
      this.pending = null;
      return Promise.resolve(this.current.value);
    }
    this.pending?.cancel();
    this.pending = null;
    const cached = expanded ? this.expanded.get(key) : undefined;
    if (cached) {
      this.current = { key, value: cached };
      return Promise.resolve(cached);
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return Promise.reject(Error('Canvas text measurement is unavailable.'));
    let previousFont = '';
    const labels = graphLabels(graph, (text, kind) => {
      const font = `${kind === 'branch' ? '13px' : kind === 'container' ? '600 14px' : '14px'} "Segoe UI", sans-serif`;
      if (font !== previousFont) {
        context.font = font;
        previousFont = font;
      }
      return context.measureText(text).width;
    });
    const worker = new Worker(workerUrl);
    const elk = new ELK({ workerFactory: () => worker });
    let cancel = () => {};
    const promise = new Promise<GraphLayout>((resolve, reject) => {
      let settled = false;
      const finish = (value: GraphLayout | null, error?: unknown) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        worker.terminate();
        if (value) resolve(value);
        else reject(error);
      };
      const timer = window.setTimeout(() => finish(null, Error('Graph layout timed out.')), 60_000);
      cancel = () => finish(null, new DOMException('Graph layout superseded.', 'AbortError'));
      worker.addEventListener('error', (event) => finish(null, Error(event.message)));
      void layoutGraph(graph, labels, (input) => elk.layout(input)).then(
        (value) => finish(value),
        (error: unknown) => finish(null, error),
      );
    });
    const pending = { key, promise, cancel };
    this.pending = pending;
    void promise.then(
      (value) => {
        if (this.pending !== pending) return;
        this.pending = null;
        this.current = { key, value };
        if (expanded) {
          this.expanded.set(key, value);
          if (this.expanded.size > 3)
            this.expanded.delete(this.expanded.keys().next().value as string);
        }
      },
      () => {
        if (this.pending === pending) this.pending = null;
      },
    );
    return promise;
  }

  dispose() {
    this.pending?.cancel();
    this.pending = null;
    this.current = null;
    this.expanded.clear();
  }
}
