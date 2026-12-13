const COLORS = ['#6C4DFF', '#FF4D8D', '#FFC93C', '#2ED3B7', '#FFFFFF'];
const PIECES = 36;

/** Deterministic pseudo-random in [0, 1) so rendering stays pure. */
function spread(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Light CSS-only confetti burst; hidden entirely under prefers-reduced-motion. */
export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true" data-testid="confetti">
      {Array.from({ length: PIECES }, (_, index) => (
        <span
          key={index}
          className="confetti__piece"
          style={{
            left: `${spread(index, 1) * 100}%`,
            backgroundColor: COLORS[index % COLORS.length],
            animationDelay: `${spread(index, 2) * 0.6}s`,
            animationDuration: `${1.8 + spread(index, 3) * 1.4}s`,
            transform: `rotate(${spread(index, 4) * 360}deg)`,
            width: `${6 + spread(index, 5) * 6}px`,
            height: `${10 + spread(index, 6) * 8}px`,
          }}
        />
      ))}
    </div>
  );
}
