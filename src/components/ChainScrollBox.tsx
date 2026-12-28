import { type ReactNode, useEffect, useRef } from 'react';

interface ChainScrollBoxProps {
  className?: string;
  children: ReactNode;
}

/**
 * Scrollable container that eliminates Chromium/Android subpixel bottom-stuck bugs
 * by chaining wheel and fresh touch swipes at either boundary directly to the page.
 */
export function ChainScrollBox({ className = '', children }: ChainScrollBoxProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const isAtTop = () => el.scrollTop <= 1;
    const isAtBottom = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 2;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const scrollingDown = e.deltaY > 0;
      const scrollingUp = e.deltaY < 0;
      if ((scrollingDown && isAtBottom()) || (scrollingUp && isAtTop())) {
        if (e.cancelable) e.preventDefault();
        window.scrollBy(0, e.deltaY);
      }
    };

    let lastY = 0;
    let chainMode: 'none' | 'up' | 'down' = 'none';
    let startedAtTop = false;
    let startedAtBottom = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      lastY = e.touches[0].clientY;
      startedAtTop = isAtTop();
      startedAtBottom = isAtBottom();
      chainMode = 'none';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const curY = e.touches[0].clientY;
      const dy = lastY - curY; // > 0 means scrolling down (finger drags up)
      lastY = curY;

      if (dy === 0) return;

      if (chainMode === 'none') {
        if (dy > 0 && startedAtBottom) {
          chainMode = 'down';
        } else if (dy < 0 && startedAtTop) {
          chainMode = 'up';
        }
      }

      if (chainMode === 'down' || chainMode === 'up') {
        if (e.cancelable) e.preventDefault();
        window.scrollBy(0, dy);
      }
    };

    const onTouchEnd = () => {
      chainMode = 'none';
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
