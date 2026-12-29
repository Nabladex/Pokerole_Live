import { memo, useCallback, useEffect, useRef } from 'react';
import {
  drawFogCanvas,
  type FogStrokeState,
} from './fogStrokeHelpers';

export interface FogCanvasOverlayHandle {
  redraw: (stroke?: Pick<FogStrokeState, 'mode' | 'keys'> | null) => void;
}

export interface FogCanvasOverlayProps {
  boardRef: React.RefObject<HTMLDivElement | null>;
  baseFogSet: ReadonlySet<string>;
  fogEnabled: boolean;
  gridCols: number;
  gridRows: number;
  isMaster: boolean;
  strokeRef: React.RefObject<FogStrokeState | null>;
  handleRef?: React.RefObject<FogCanvasOverlayHandle | null>;
}

export const FogCanvasOverlay = memo(function FogCanvasOverlay({
  boardRef,
  baseFogSet,
  fogEnabled,
  gridCols,
  gridRows,
  isMaster,
  strokeRef,
  handleRef,
}: FogCanvasOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const syncSizeAndDraw = useCallback(
    (strokeOverride?: Pick<FogStrokeState, 'mode' | 'keys'> | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const target = boardRef.current ?? canvas.parentElement;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const cssWidth = rect.width;
      const cssHeight = rect.height;
      if (cssWidth <= 0 || cssHeight <= 0) return;

      const dpr =
        typeof window !== 'undefined' && window.devicePixelRatio > 0
          ? window.devicePixelRatio
          : 1;
      const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));
      if (canvas.width !== pixelWidth) {
        canvas.width = pixelWidth;
      }
      if (canvas.height !== pixelHeight) {
        canvas.height = pixelHeight;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const activeStroke =
        strokeOverride !== undefined ? strokeOverride : strokeRef.current;

      drawFogCanvas({
        ctx,
        cssWidth,
        cssHeight,
        dpr,
        gridCols,
        gridRows,
        isMaster,
        baseFogSet,
        fogEnabled,
        stroke: activeStroke,
      });
    },
    [boardRef, strokeRef, gridCols, gridRows, isMaster, baseFogSet, fogEnabled],
  );

  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      redraw: (stroke) => {
        syncSizeAndDraw(stroke);
      },
    };
    return () => {
      handleRef.current = null;
    };
  }, [handleRef, syncSizeAndDraw]);

  useEffect(() => {
    syncSizeAndDraw();
  }, [syncSizeAndDraw]);

  useEffect(() => {
    const target = boardRef.current ?? canvasRef.current?.parentElement;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      syncSizeAndDraw();
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [boardRef, syncSizeAndDraw]);

  return (
    <div
      data-testid="map-fog-overlay"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
});
