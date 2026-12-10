import { shapeById, type ShapeId } from '.';

/** A template shape filled with any color. The soft outline keeps white and beige visible on white tiles. */
export default function ShapeIcon({ shape, color, size = 40 }: { shape: ShapeId; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d={shapeById[shape].d}
        fill={color}
        fillRule="nonzero"
        stroke="#2b322e"
        strokeOpacity={0.4}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </svg>
  );
}
