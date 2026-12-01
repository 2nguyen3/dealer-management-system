import type { CSSProperties } from 'react'
import type { MascotVariant } from './appearance'
import styles from './PetMascot.module.css'

export type PetMood =
  'idle' | 'wave' | 'happy' | 'think' | 'puzzled' | 'sad' | 'sleep'

/** Where the pet looks, each axis in [-1, 1]. */
export interface PetLook {
  x: number
  y: number
}

const INK = '#20252c'
const PAPER = '#f1f2ee'
const METAL = '#b8bec5'

function Eyes({ mood, robot }: { mood: PetMood; robot: boolean }) {
  const ink = robot ? PAPER : INK
  if (mood === 'happy' || mood === 'wave' || mood === 'sleep') {
    const sleeping = mood === 'sleep'
    return (
      <g
        data-eyes={sleeping ? 'sleep' : 'happy'}
        stroke={ink}
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      >
        <path d={sleeping ? 'M22 29 Q25 32 28 29' : 'M22 30 Q25 25 28 30'} />
        <path d={sleeping ? 'M36 29 Q39 32 42 29' : 'M36 30 Q39 25 42 30'} />
      </g>
    )
  }
  return (
    <g data-eyes={mood}>
      <g className={styles.gaze} data-thinking={mood === 'think'} fill={ink}>
        <rect
          x="23"
          y={mood === 'sad' ? 28 : 25.5}
          width="4"
          height={mood === 'sad' ? 5 : 7}
          rx="2"
        />
        <rect
          x="37"
          y={mood === 'puzzled' ? 27 : mood === 'sad' ? 28 : 25.5}
          width="4"
          height={mood === 'puzzled' || mood === 'sad' ? 5 : 7}
          rx="2"
        />
        {!robot && (
          <g fill={PAPER}>
            <circle cx="24.3" cy="27" r="0.7" />
            <circle cx="38.3" cy="27" r="0.7" />
          </g>
        )}
      </g>
      {mood === 'sad' && (
        <g stroke={ink} strokeWidth="1.5" strokeLinecap="round">
          <path d="M22 24.5 28 23" />
          <path d="M36 23 42 24.5" />
        </g>
      )}
      {mood === 'puzzled' && (
        <path
          d="m36 23 6-1.5"
          stroke={ink}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </g>
  )
}

function Mouth({ mood, robot }: { mood: PetMood; robot: boolean }) {
  const ink = robot ? PAPER : INK
  if (mood === 'sleep')
    return <ellipse cx="32" cy="37" rx="1.4" ry="1.8" fill={ink} />
  if (mood === 'happy' || mood === 'wave')
    return <path d="M28.5 35.5 Q32 42 35.5 35.5 Z" fill={ink} />
  return (
    <path
      d={
        mood === 'sad'
          ? 'M29 38 Q32 34.5 35 38'
          : mood === 'puzzled'
            ? 'M28.5 37 Q30.5 35.5 32 37 T35.5 37'
            : mood === 'think'
              ? 'M30 37 h4'
              : 'M29 36 Q32 39 35 36'
      }
      stroke={ink}
      strokeWidth="1.5"
      strokeLinecap="round"
      fill="none"
    />
  )
}

function Silhouette({ variant }: { variant: MascotVariant }) {
  switch (variant) {
    case 'robot':
      return (
        <g data-shape="robot">
          <path d="M32 12 V7" stroke="var(--primary)" strokeWidth="2.5" />
          <circle cx="32" cy="6" r="3" fill={METAL} />
          <rect x="7" y="25" width="8" height="13" rx="4" fill={METAL} />
          <rect x="49" y="25" width="8" height="13" rx="4" fill={METAL} />
          <rect x="21" y="47" width="8" height="10" rx="3" fill={INK} />
          <rect x="35" y="47" width="8" height="10" rx="3" fill={INK} />
          <rect
            x="12"
            y="12"
            width="40"
            height="39"
            rx="14"
            fill="var(--primary)"
          />
          <path
            d="M19 18 Q23 15 29 15"
            stroke={PAPER}
            strokeOpacity=".55"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="17" y="21" width="30" height="22" rx="8" fill={INK} />
          <path
            d="M26 47 h12"
            stroke={INK}
            strokeOpacity=".25"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g className={styles.hand}>
            <rect
              x="51"
              y="36"
              width="7"
              height="12"
              rx="3.5"
              fill="var(--primary)"
            />
            <circle cx="54.5" cy="39" r="1" fill={PAPER} opacity=".6" />
          </g>
          <rect
            x="6"
            y="36"
            width="7"
            height="12"
            rx="3.5"
            fill="var(--primary)"
          />
        </g>
      )
    case 'cat':
      return (
        <g data-shape="cat">
          <path
            d="M45 49 C62 54 62 36 55 37 C50 38 56 44 50 45"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M18 24 16 7 Q24 8 29 18 M35 18 Q42 8 49 7 L47 27"
            fill="var(--primary)"
            stroke="var(--primary)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="m19 12 2 11 6-4 M45 12 l-6 7 6 4"
            fill={PAPER}
            opacity=".65"
          />
          <path
            d="M15 29 Q14 18 32 18 Q50 18 49 29 L47 45 Q44 55 32 55 Q20 55 17 45 Z"
            fill="var(--primary)"
          />
          <ellipse cx="32" cy="34" rx="15" ry="13" fill={PAPER} />
          <path d="m30 32 2 2 2-2" fill={INK} />
          <path
            d="M16 33 10 32 M16 37 10 39 M48 33 54 32 M48 37 54 39"
            stroke={INK}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <ellipse cx="25" cy="53" rx="5" ry="3" fill={PAPER} />
          <ellipse cx="39" cy="53" rx="5" ry="3" fill={PAPER} />
          <g className={styles.hand}>
            <ellipse cx="49" cy="45" rx="4" ry="6" fill="var(--primary)" />
            <path
              d="m47.5 47 .2 2 m2-2 .2 2"
              stroke={INK}
              strokeOpacity=".4"
              strokeLinecap="round"
            />
          </g>
        </g>
      )
    case 'fox':
      return (
        <g data-shape="fox">
          <path
            d="M39 50 Q54 57 60 40 Q52 33 46 38 Q47 44 39 44"
            fill="var(--primary)"
          />
          <path
            d="M53 38 Q57 38 60 40 Q58 47 54 49 L51 46 54 44 51 42 Z"
            fill={PAPER}
          />
          <path
            d="M20 32 Q15 46 22 54 H40 Q47 45 41 32"
            fill="var(--primary)"
          />
          <path
            d="m17 28-3-22 16 13 h4 L50 6 47 28 32 46 Z"
            fill="var(--primary)"
            stroke="var(--primary)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="m18 13 2 11 6-4 M46 13 l-8 7 6 4" fill={INK} opacity=".35" />
          <path
            d="M16 27 Q23 24 32 34 Q41 24 48 27 L44 37 32 46 20 37 Z"
            fill={PAPER}
          />
          <path d="M29.5 32 h5 L32 35 Z" fill={INK} />
          <path d="m27 46 5 5 5-5" fill={PAPER} />
          <path
            d="M23 53 h6 M35 53 h6"
            stroke={INK}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <g className={styles.hand}>
            <path
              d="M45 39 Q53 40 49 49 Q45 52 44 47 Z"
              fill="var(--primary)"
            />
            <path
              d="m45 48 4 1"
              stroke={INK}
              strokeOpacity=".4"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </g>
      )
    case 'owl':
      return (
        <g data-shape="owl">
          <path
            d="m16 25-3-16 13 8 h12 L51 9 48 25 Q55 49 42 54 H22 Q9 49 16 25"
            fill="var(--primary)"
          />
          <path
            d="m18 18 5 3 M41 21 l5-3"
            stroke={INK}
            strokeOpacity=".3"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M32 24 C22 13 11 25 18 37 Q22 43 32 42 Q42 43 46 37 C53 25 42 13 32 24"
            fill={PAPER}
          />
          <path d="m29.5 32 2.5 4 2.5-4 L32 30 Z" fill={INK} />
          <path d="M13 31 Q6 43 17 49 L20 38" fill="var(--primary)" />
          <path
            d="M23 46 l3 3 3-3 m6 0 3 3 3-3 M29 50 l3 2 3-2"
            fill="none"
            stroke={PAPER}
            strokeOpacity=".65"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M23 55 h6 M35 55 h6"
            stroke={INK}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <g className={styles.hand}>
            <path d="M49 31 Q58 43 47 49 L43 38" fill="var(--primary)" />
            <path
              d="m49 40-1 4"
              stroke={INK}
              strokeOpacity=".25"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </g>
      )
  }
}

/** Decorative; the host supplies the accessible name. No idle animation or JS loop. */
export function PetMascot({
  mood,
  look,
  size = 64,
  variant = 'robot',
  effects = true,
}: {
  mood: PetMood
  look?: PetLook
  size?: number
  variant?: MascotVariant
  effects?: boolean
}) {
  const clamp = (value: number) =>
    Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0
  const gaze = look
    ? { '--pet-look-x': clamp(look.x), '--pet-look-y': clamp(look.y) }
    : {}
  return (
    <span
      aria-hidden="true"
      className={styles.root}
      data-mood={mood}
      data-variant={variant}
      data-effects={effects}
      style={{ width: size, height: size, ...gaze } as CSSProperties}
    >
      <span className={styles.shadow} />
      <span key={`${variant}-${mood}`} className={styles.pose}>
        <svg
          viewBox="0 0 64 64"
          width={size}
          height={size}
          focusable="false"
          className={styles.drawing}
        >
          <Silhouette variant={variant} />
          <Eyes mood={mood} robot={variant === 'robot'} />
          <Mouth mood={mood} robot={variant === 'robot'} />
          {mood === 'think' && (
            <g className={styles.signal} fill={METAL}>
              <circle cx="47" cy="11" r="1.5" />
              <circle cx="51" cy="7" r="2" />
              <circle cx="56" cy="4" r="2.5" />
            </g>
          )}
          {mood === 'puzzled' && (
            <text
              x="53"
              y="17"
              textAnchor="middle"
              fill={INK}
              stroke={PAPER}
              strokeWidth=".6"
              paintOrder="stroke"
              fontSize="13"
              fontWeight="700"
            >
              ?
            </text>
          )}
          {mood === 'sleep' && (
            <text
              className={styles.sleep}
              x="52"
              y="15"
              fill={METAL}
              fontSize="11"
              fontWeight="600"
            >
              z
            </text>
          )}
        </svg>
      </span>
    </span>
  )
}
