import { isDark } from '../color';
import { shapeById, type ShapeId } from '.';

/** A template shape filled with any color. The soft outline keeps white and beige visible on white tiles, and detail lines turn white on dark colors. */
export default function ShapeIcon({ shape, color, size = 40 }: { shape: ShapeId; color: string; size?: number }) {
  const { d, lines } = shapeById[shape];
  const dark = isDark(color);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d={d}
        fill={color}
        fillRule="nonzero"
        stroke="#2b322e"
        strokeOpacity={0.4}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {lines && (
        <path
          d={lines}
          fill="none"
          stroke={dark ? '#ffffff' : '#2b322e'}
          strokeOpacity={dark ? 0.6 : 0.4}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
