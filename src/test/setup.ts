import '@testing-library/jest-dom/vitest';

if (typeof HTMLCanvasElement !== 'undefined') {
  const createStubContext2D = (): CanvasRenderingContext2D =>
    ({
      save: () => undefined,
      restore: () => undefined,
      clearRect: () => undefined,
      fillRect: () => undefined,
      strokeRect: () => undefined,
      beginPath: () => undefined,
      closePath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      quadraticCurveTo: () => undefined,
      arc: () => undefined,
      clip: () => undefined,
      rect: () => undefined,
      fill: () => undefined,
      stroke: () => undefined,
      drawImage: () => undefined,
      setLineDash: () => undefined,
      fillText: () => undefined,
      measureText: (text: string) => ({ width: text.length * 7 }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      getImageData: () => ({ data: new Uint8ClampedArray([245, 166, 35, 255]) }),
      fillStyle: '#15161b',
      strokeStyle: '#f5a623',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      font: '12px sans-serif',
    }) as unknown as CanvasRenderingContext2D;

  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => createStubContext2D(),
  });

  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: () => 'data:image/png;base64,iVBORw0KGgo=',
  });
}
