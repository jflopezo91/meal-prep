import { useEffect, useRef } from 'react';

const COLORS = ['#7dd3fc', '#e0f2fe', '#fbbf24', '#fb7185', '#34d399', '#818cf8'];
const PIECES = Array.from({ length: 30 }, (_, i) => ({ ice: i % 3 === 0, color: i % 3 === 0 ? COLORS[i % 2] : COLORS[2 + (i % 4)] }));

// Ice cubes and confetti thrown over the picture. Mount it with a new key for each burst.
export function Celebration() {
  const box = useRef(null);
  useEffect(() => {
    const node = box.current;
    if (!node?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const { height } = node.getBoundingClientRect();
    const runs = [...node.children].map((piece, i) => {
      const side = (i / (PIECES.length - 1)) * 2 - 1;
      const x = side * 130 + (Math.random() - 0.5) * 40, up = height * (0.45 + Math.random() * 0.4), turn = (Math.random() - 0.5) * 900;
      return piece.animate([
        { transform: 'translate(0, 0) rotate(0deg) scale(0.4)', opacity: 1, easing: 'cubic-bezier(0.15, 0.7, 0.4, 1)' },
        { transform: `translate(${x * 0.7}px, ${-up}px) rotate(${turn * 0.5}deg) scale(1)`, opacity: 1, offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
        { transform: `translate(${x}px, ${height * 0.35}px) rotate(${turn}deg) scale(1)`, opacity: 0 },
      ], { duration: 1500 + Math.random() * 500, delay: 350 + Math.random() * 120, fill: 'forwards' });
    });
    return () => runs.forEach(run => run.cancel());
  }, []);
  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {PIECES.map(({ ice, color }, i) => (
        <span key={i} className="absolute left-1/2 top-3/4 opacity-0"
          style={{ width: ice ? 13 : 7, height: ice ? 13 : 11, borderRadius: ice ? 3 : 1, background: color, border: ice ? '1px solid #ffffffcc' : 'none' }} />
      ))}
    </div>
  );
}
