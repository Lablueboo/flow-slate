import {
  Button,
  type ButtonProps,
  Popover,
  PopoverSurface,
  PopoverTrigger,
} from '@fluentui/react-components';
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Icon } from '../../Icons.js';

export type ToolbarPopoverRender = (controls: {
  preview: boolean;
  close: (restoreFocus?: boolean) => void;
}) => ReactNode;

type Mode = 'closed' | 'hover' | 'focus' | 'pinned';

export function ToolbarPopover({
  glyph,
  label,
  triggerRef,
  triggerText,
  triggerClassName,
  surfaceClassName,
  surfaceLabel,
  surfaceLabelledBy,
  surfaceRole,
  ariaHasPopup,
  disabled = false,
  children,
}: {
  glyph: ComponentProps<typeof Icon>['name'];
  label: string;
  triggerRef?: RefObject<HTMLButtonElement | null> | undefined;
  triggerText?: ReactNode | undefined;
  triggerClassName?: string | undefined;
  surfaceClassName?: string | undefined;
  surfaceLabel?: string | undefined;
  surfaceLabelledBy?: string | undefined;
  surfaceRole?: 'dialog' | 'group' | 'region' | undefined;
  ariaHasPopup?: ButtonProps['aria-haspopup'] | undefined;
  disabled?: boolean;
  children: ToolbarPopoverRender;
}) {
  const [mode, setMode] = useState<Mode>('closed');
  const surfaceId = useId();
  const modeRef = useRef<Mode>('closed');
  const trigger = useRef<HTMLButtonElement>(null);
  const returningFocus = useRef(false);
  const pointerDown = useRef(false);
  const pinSource = useRef<'trigger' | 'surface' | null>(null);
  const preview = mode === 'hover' || mode === 'focus';
  const open = !disabled && mode !== 'closed';

  const updateMode = useCallback((next: Mode | ((current: Mode) => Mode)) => {
    const resolved = typeof next === 'function' ? next(modeRef.current) : next;
    modeRef.current = resolved;
    setMode(resolved);
  }, []);

  useEffect(() => {
    if (disabled && mode !== 'closed') updateMode('closed');
  }, [disabled, mode, updateMode]);

  useEffect(() => {
    if (mode !== 'pinned' || pinSource.current !== 'trigger') return;
    pinSource.current = null;
    const surface = document.getElementById(surfaceId);
    if (!surface || surface.contains(document.activeElement)) return;
    const first = surface.querySelector<HTMLElement>(
      'select:not(:disabled), input:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
    );
    first?.focus();
  }, [mode, surfaceId]);

  function close(restoreFocus = false) {
    const wasPinned = modeRef.current === 'pinned';
    updateMode('closed');
    if (restoreFocus && wasPinned) {
      returningFocus.current = true;
      trigger.current?.focus();
      returningFocus.current = false;
    }
  }

  return (
    <Popover
      inline
      open={open}
      openOnHover={!disabled && (mode === 'closed' || mode === 'hover')}
      unstable_disableAutoFocus={preview}
      mouseLeaveDelay={220}
      positioning="below-end"
      onOpenChange={(event, data) => {
        if (disabled) return;
        if (event.type === 'mouseenter') {
          updateMode((current) => (current === 'pinned' ? current : 'hover'));
          return;
        }
        if (data.open || (event.type === 'click' && preview)) {
          pinSource.current = 'trigger';
          updateMode('pinned');
          return;
        }
        const wasPinned = modeRef.current === 'pinned';
        updateMode('closed');
        if (wasPinned && event.type === 'keydown') {
          returningFocus.current = true;
          trigger.current?.focus();
          returningFocus.current = false;
        }
      }}
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          ref={(element) => {
            trigger.current = element;
            if (triggerRef) triggerRef.current = element;
          }}
          appearance="subtle"
          disabled={disabled}
          className={triggerClassName}
          aria-label={label}
          aria-haspopup={ariaHasPopup}
          icon={<Icon name={glyph} />}
          onPointerDown={() => {
            pointerDown.current = true;
          }}
          onClick={() => {
            pointerDown.current = false;
          }}
          onFocus={() => {
            const fromPointer = pointerDown.current;
            pointerDown.current = false;
            if (disabled || fromPointer || returningFocus.current) return;
            updateMode((current) => (current === 'pinned' ? current : 'focus'));
          }}
          onBlur={(event) => {
            const surface = document.getElementById(surfaceId);
            if (
              modeRef.current === 'focus' &&
              !surface?.contains(event.relatedTarget as Node | null)
            )
              updateMode('closed');
          }}
        >
          {triggerText}
        </Button>
      </PopoverTrigger>
      <PopoverSurface
        id={surfaceId}
        className={surfaceClassName}
        role={surfaceRole}
        aria-label={surfaceLabelledBy ? undefined : surfaceLabel}
        aria-labelledby={surfaceLabelledBy}
        onPointerDownCapture={() => {
          if (preview) {
            pinSource.current = 'surface';
            updateMode('pinned');
          }
        }}
        onFocusCapture={() => {
          if (preview) {
            pinSource.current = 'surface';
            updateMode('pinned');
          }
        }}
      >
        {open && children({ preview, close })}
      </PopoverSurface>
    </Popover>
  );
}
