import {
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type RefObject,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, X } from 'lucide-react';
import { usePortalTarget } from '../portal';
import { isEmbedded } from '../runtime';
import { cn } from '../utils';

// Overlays can be stacked (for example, a confirmation on top of an edit drawer).
// Keep one shared stack so scroll locking and Escape only affect the top-most layer.
let overlayStack: symbol[] = [];
let savedBodyOverflow = '';
let savedScrollerOverflow = '';
let lockedScroller: HTMLElement | null = null;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function visibleFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true',
  );
}

function useOverlay(
  open: boolean,
  onClose: () => void,
  containerRef: RefObject<HTMLElement | null>,
) {
  const overlayId = useRef<symbol | null>(null);
  if (!overlayId.current) overlayId.current = Symbol('overlay');
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = overlayId.current as symbol;
    const container = containerRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlayStack.push(id);
    if (overlayStack.length === 1) {
      if (isEmbedded()) {
        // In DSH the workbench's `.page-content` is the scroll container; the
        // host document body is not what should be locked.
        const scroller = document.querySelector<HTMLElement>('.abw-root .page-content');
        if (scroller) {
          lockedScroller = scroller;
          savedScrollerOverflow = scroller.style.overflow;
          scroller.style.overflow = 'hidden';
        }
      }
      if (!lockedScroller) {
        savedBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    }

    const focusFrame = window.requestAnimationFrame(() => {
      if (overlayStack[overlayStack.length - 1] !== id || !container) return;
      if (container.contains(document.activeElement)) return;
      const preferred = container.querySelector<HTMLElement>('[data-overlay-autofocus]');
      const first = visibleFocusable(container)[0];
      (preferred || first || container).focus({ preventScroll: true });
    });

    const handler = (event: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== id) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !container) return;
      const items = visibleFocusable(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', handler, true);
      overlayStack = overlayStack.filter((item) => item !== id);
      if (overlayStack.length === 0) {
        if (lockedScroller) {
          lockedScroller.style.overflow = savedScrollerOverflow;
          lockedScroller = null;
        } else {
          document.body.style.overflow = savedBodyOverflow;
        }
      }
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open, containerRef]);
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLElement>(null);
  useOverlay(open, onClose, dialogRef);
  const titleId = useId();
  const portalTarget = usePortalTarget();
  if (!open) return null;

  const onBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <div className="overlay-backdrop" onMouseDown={onBackdrop}>
      <section
        ref={dialogRef}
        tabIndex={-1}
        className={cn('modal-card', `modal-${size}`, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
      >
        {(title || description) && (
          <header className="modal-head">
            <div>
              {title && (
                <h2 id={titleId} className="modal-title">
                  {title}
                </h2>
              )}
              {description && <p className="modal-description">{description}</p>}
            </div>
            <button type="button" className="icon-btn subtle" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </header>
        )}
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </section>
    </div>,
    portalTarget,
  );
}

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'md' | 'lg';
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'md' }: DrawerProps) {
  const panelRef = useRef<HTMLElement>(null);
  useOverlay(open, onClose, panelRef);
  const titleId = useId();
  const portalTarget = usePortalTarget();
  if (!open) return null;

  return createPortal(
    <div
      className="overlay-backdrop drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        tabIndex={-1}
        className={cn('drawer-panel', `drawer-${width}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="drawer-head">
          <div>
            <h2 id={titleId} className="drawer-title">
              {title}
            </h2>
            {subtitle && <p className="drawer-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn subtle" onClick={onClose} aria-label="关闭抽屉">
            <X size={19} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>,
    portalTarget,
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = true,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
            data-overlay-autofocus={loading ? undefined : ''}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cn('btn', danger ? 'btn-danger' : 'btn-primary')}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <LoaderCircle className="spin" size={16} />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-copy">{description}</p>
    </Modal>
  );
}
