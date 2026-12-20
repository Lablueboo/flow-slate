import { Combobox, Option } from '@fluentui/react-components';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GraphNode } from '../../../core/graph.js';
import { Icon } from '../../Icons.js';

export function GraphPicker({
  nodes,
  hidden,
  selected,
  disabled,
  choose,
}: {
  nodes: readonly GraphNode[];
  hidden: ReadonlySet<string>;
  selected: GraphNode | undefined;
  disabled: boolean;
  choose: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const duplicateNames = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const node of nodes) {
      if (node.kind === 'branch') continue;
      if (seen.has(node.name)) repeated.add(node.name);
      seen.add(node.name);
    }
    return repeated;
  }, [nodes]);
  const term = query?.trim().toLocaleLowerCase();
  const results = !open
    ? []
    : nodes.filter(
        (node) =>
          node.kind !== 'branch' &&
          (term
            ? [node.name, node.type, node.connector, term.includes('/') ? node.id : ''].some(
                (value) => value.toLocaleLowerCase().includes(term),
              )
            : !hidden.has(node.id)),
      );
  return (
    <div className="graph-picker">
      <Icon name="search" />
      <Combobox
        inlinePopup
        open={open}
        aria-label={t('graph.select')}
        placeholder={t('graph.search')}
        title={selected?.name}
        disabled={disabled}
        value={query ?? selected?.name ?? ''}
        selectedOptions={selected ? [selected.id] : []}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setOpen(true);
          setQuery(event.target.value);
        }}
        onOpenChange={(_, data) => {
          setOpen(data.open);
          if (!data.open) setQuery(null);
        }}
        onBlur={() => setQuery(null)}
        onOptionSelect={(_, data) => {
          if (data.optionValue) {
            setQuery(null);
            choose(data.optionValue);
          }
        }}
      >
        {results.map((node) => (
          <Option key={node.id} value={node.id} text={node.name} title={node.id}>
            <span>
              {node.name}
              {duplicateNames.has(node.name) && <small className="graph-location">{node.id}</small>}
            </span>
            {(node.connector || node.type) !== node.name && (
              <small>{node.connector || node.type}</small>
            )}
          </Option>
        ))}
        {open && !results.length && <Option disabled>{t('graph.none')}</Option>}
      </Combobox>
    </div>
  );
}
