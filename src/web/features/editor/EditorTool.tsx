import { Button, type ButtonProps, Tooltip } from '@fluentui/react-components';
import type { ComponentProps } from 'react';
import { Icon } from '../../Icons.js';

export function EditorTool({
  label,
  glyph,
  showLabel = false,
  ...props
}: ButtonProps & {
  label: string;
  glyph: ComponentProps<typeof Icon>['name'];
  showLabel?: boolean;
}) {
  const control = (
    <Button
      {...props}
      aria-label={label}
      appearance={showLabel ? 'secondary' : 'subtle'}
      icon={<Icon name={glyph} />}
    >
      {showLabel ? label : undefined}
    </Button>
  );
  return showLabel ? (
    control
  ) : (
    <Tooltip content={label} appearance="inverted" relationship="label" positioning="below">
      {control}
    </Tooltip>
  );
}
