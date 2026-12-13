import React from 'react';

/* Reindeer drawn facing right, hooves on (0,0). */
function Reindeer({
  x,
  y,
  scale = 1,
  flip = false,
  graze = false,
  rudolph = false,
  delay = 0,
}) {
  const body = '#a8693a';
  const headTransform = graze ? 'translate(12 44) rotate(75 92 -88)' : undefined;

  return (
    <g
      className="yard-deer"
      transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}
    >
      {/* far legs */}
      <g stroke="#7a4c2b" strokeWidth="6.5" strokeLinecap="round">
        <line x1="34" y1="-40" x2="34" y2="-6" />
        <line x1="78" y1="-40" x2="78" y2="-6" />
      </g>
      <g stroke="#2f2420" strokeWidth="7" strokeLinecap="round">
        <line x1="34" y1="-5" x2="34" y2="0" />
        <line x1="78" y1="-5" x2="78" y2="0" />
      </g>

      {/* tail */}
      <ellipse cx="14" cy="-60" rx="5.5" ry="4.5" fill="#fff" stroke="#d3c3ae" strokeWidth=".8" />

      {/* body */}
      <ellipse cx="50" cy="-52" rx="36" ry="19" fill={body} />
      <ellipse cx="52" cy="-42" rx="26" ry="8" fill="#e9cfa8" opacity=".92" />

      {/* near legs */}
      <g stroke="#9a6137" strokeWidth="7" strokeLinecap="round">
        <line x1="22" y1="-40" x2="22" y2="-6" />
        <line x1="68" y1="-40" x2="68" y2="-6" />
      </g>
      <g stroke="#2f2420" strokeWidth="7.5" strokeLinecap="round">
        <line x1="22" y1="-5" x2="22" y2="0" />
        <line x1="68" y1="-5" x2="68" y2="0" />
      </g>

      {/* neck */}
      {graze ? (
        <path
          d="M72 -62 Q92 -62 104 -44"
          stroke={body}
          strokeWidth="15"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <path
          d="M72 -62 Q86 -70 92 -88"
          stroke={body}
          strokeWidth="15"
          strokeLinecap="round"
          fill="none"
        />
      )}
      <ellipse cx="80" cy="-58" rx="9" ry="10" fill="#f5ead8" />

      {/* head */}
      <g
        className={graze ? 'yard-nod yard-nod--graze' : 'yard-nod'}
        style={{
          animationDelay: `${delay}s`,
          transformOrigin: graze ? '104px -44px' : '92px -88px',
        }}
      >
        <g transform={headTransform}>
          <g>
            {/* antlers */}
            <g
              stroke="#6a4527"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M96 -102 C92 -118 98 -128 94 -140" />
              <path d="M95 -118 C88 -122 84 -128 80 -128" />
              <path d="M97 -126 C104 -130 108 -136 108 -140" />
              <path d="M102 -102 C105 -118 113 -126 115 -138" />
              <path d="M106 -118 C113 -120 119 -124 123 -124" />
            </g>
            <ellipse
              cx="92"
              cy="-102"
              rx="4"
              ry="8"
              transform="rotate(-35 92 -102)"
              fill="#8d5a34"
            />
            <ellipse
              cx="100"
              cy="-94"
              rx="13"
              ry="10.5"
              transform="rotate(-12 100 -94)"
              fill={body}
            />
            <ellipse cx="111" cy="-90" rx="9" ry="7" fill="#e0b88c" />
            {rudolph && (
              <circle
                className="yard-nose-glow"
                cx="118"
                cy="-90"
                r="8"
                fill="rgba(255,45,45,.4)"
              />
            )}
            <circle
              cx="118"
              cy="-90"
              r="3.8"
              fill={rudolph ? '#ff2d2d' : '#2b2220'}
            />
            <circle cx="102" cy="-97" r="2.2" fill="#1f1a18" />
            <circle cx="102.7" cy="-97.7" r=".7" fill="#fff" />
          </g>
        </g>
      </g>

      {/* scarf */}
      <path
        d={graze ? 'M82 -62 Q94 -60 100 -50' : 'M79 -78 Q88 -70 96 -80'}
        stroke="#ff6418"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={graze ? 'M86 -60 L84 -44' : 'M82 -74 L80 -58'}
        stroke="#ff6418"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx={graze ? 93 : 88} cy={graze ? -56 : -72} r="2.6" fill="#ffd24a" />

      {/* snow on the back */}
      <path
        d="M20 -66 Q36 -80 52 -72 Q68 -80 82 -66 Q60 -70 50 -66 Q36 -70 20 -66 Z"
        fill="#fff"
        stroke="#d0e1f0"
        strokeWidth=".9"
      />
    </g>
  );
}

const ICICLES = [
  [330, 12],
  [358, 9],
  [398, 14],
  [424, 8],
  [466, 13],
  [500, 9],
  [532, 15],
  [558, 8],
];

const LIGHT_COLORS = ['#ffd24a', '#5fd16a', '#ff5f5f', '#5fb8ff'];

export default function SnowYard({ svgRef }) {
  const lights = [];
  for (let i = 0; i < 11; i += 1) {
    lights.push({
      x: 322 + i * 24.6,
      y: 146 + (i % 2 === 0 ? 0 : 3),
      c: LIGHT_COLORS[i % LIGHT_COLORS.length],
      d: (i % 4) * 0.45,
    });
  }

  return (
    <svg
      ref={svgRef}
      className="snow-yard"
      viewBox="0 0 620 240"
      preserveAspectRatio="xMaxYMax meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="yardMound" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e8f1f9" />
        </linearGradient>
        <clipPath id="yardRoofClip">
          <polygon points="298,138 440,32 582,138" />
        </clipPath>
        <radialGradient id="yardWindowGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffd36b" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd36b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* distant mound */}
      <path
        d="M0 240 L0 212 C50 204 100 208 150 210 C200 212 240 204 290 198 C340 190 390 196 440 195 C490 194 545 198 585 202 C602 204 612 208 620 210 L620 240 Z"
        fill="#d9e7f3"
      />

      {/* window light spilling on the snow */}
      <ellipse
        className="yard-glow"
        cx="394"
        cy="214"
        rx="70"
        ry="20"
        fill="url(#yardWindowGlow)"
      />

      {/* ---------- house ---------- */}
      <g>
        {/* walls */}
        <rect x="340" y="124" width="200" height="100" fill="#d93b2b" />
        <g stroke="rgba(110,16,10,.22)" strokeWidth="1.2">
          {[136, 148, 160, 172, 184, 196, 208].map((yy) => (
            <line key={yy} x1="340" y1={yy} x2="540" y2={yy} />
          ))}
        </g>
        <rect x="340" y="124" width="200" height="14" fill="rgba(80,10,6,.25)" />

        {/* roof: shingles (snow on top is drawn live on the canvas) */}
        <polygon
          points="298,138 440,32 582,138"
          fill="#7b4036"
          stroke="#4a2a23"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <g clipPath="url(#yardRoofClip)" stroke="#4a2a23" strokeWidth="1.6" opacity=".55">
          {[46, 58, 70, 82, 94, 106, 118, 130].map((yy) => (
            <line key={yy} x1="290" y1={yy} x2="590" y2={yy} />
          ))}
        </g>
        <rect x="302" y="134" width="276" height="7" fill="#4a2e26" />

        {/* chimney */}
        <rect x="494" y="44" width="26" height="56" fill="#a8412f" />
        <g stroke="rgba(60,15,8,.35)" strokeWidth="1">
          <line x1="494" y1="56" x2="520" y2="56" />
          <line x1="494" y1="68" x2="520" y2="68" />
          <line x1="494" y1="80" x2="520" y2="80" />
          <line x1="507" y1="44" x2="507" y2="56" />
          <line x1="500" y1="56" x2="500" y2="68" />
          <line x1="513" y1="68" x2="513" y2="80" />
        </g>
        <rect x="490" y="40" width="34" height="8" fill="#7b2f23" />
        <path
          d="M488 41 Q494 30 507 34 Q520 28 526 41 Z"
          fill="#fff"
          stroke="#cfe0ef"
          strokeWidth=".9"
        />

        {/* icicles */}
        <g fill="#e3f2ff" stroke="#b9d6ee" strokeWidth=".7">
          {ICICLES.map(([ix, len]) => (
            <polygon
              key={ix}
              points={`${ix - 4},141 ${ix + 4},141 ${ix},${141 + len}`}
            />
          ))}
        </g>

        {/* string lights */}
        <path
          d="M318 144 Q330 154 342 146 T366 146 T391 146 T416 146 T440 146 T465 146 T490 146 T514 146 T539 146 T563 146"
          stroke="rgba(30,30,30,.45)"
          strokeWidth="1"
          fill="none"
        />
        {lights.map((l, i) => (
          <circle
            key={i}
            className="yard-light"
            cx={l.x}
            cy={l.y + 4}
            r="3.2"
            fill={l.c}
            style={{ animationDelay: `${l.d}s` }}
          />
        ))}

        {/* window */}
        <rect x="364" y="162" width="60" height="48" rx="4" fill="#fff4e0" />
        <rect
          className="yard-window"
          x="370"
          y="168"
          width="48"
          height="36"
          fill="#ffd36b"
        />
        <g stroke="#fff4e0" strokeWidth="3">
          <line x1="394" y1="168" x2="394" y2="204" />
          <line x1="370" y1="186" x2="418" y2="186" />
        </g>
        <path
          d="M360 210 Q394 204 428 210 L428 215 L360 215 Z"
          fill="#fff"
          stroke="#cfe0ef"
          strokeWidth=".9"
        />

        {/* door */}
        <path
          d="M452 224 V168 Q452 152 468 152 H484 Q500 152 500 168 V224 Z"
          fill="#7a4a2e"
          stroke="#4d2d1b"
          strokeWidth="1.5"
        />
        <g stroke="rgba(40,20,10,.35)" strokeWidth="1.2" fill="none">
          <rect x="458" y="176" width="16" height="18" rx="2" />
          <rect x="478" y="176" width="16" height="18" rx="2" />
          <rect x="458" y="198" width="16" height="20" rx="2" />
          <rect x="478" y="198" width="16" height="20" rx="2" />
        </g>
        <circle cx="494" cy="198" r="2.6" fill="#ffd24a" />
        <circle
          cx="476"
          cy="171"
          r="9"
          fill="none"
          stroke="#2f8f4a"
          strokeWidth="5"
        />
        <g fill="#ff4040">
          <circle cx="470" cy="165" r="2" />
          <circle cx="483" cy="168" r="2" />
          <circle cx="474" cy="180" r="2" />
        </g>
        <path d="M472 162 L476 167 L480 162 L476 164 Z" fill="#ff4040" />

        {/* porch lamp */}
        <circle
          className="yard-glow"
          cx="518"
          cy="178"
          r="15"
          fill="rgba(255,211,107,.35)"
        />
        <rect x="514" y="172" width="8" height="12" rx="2" fill="#ffe27a" stroke="#7a5a12" strokeWidth="1" />
      </g>

      {/* ---------- reindeer ---------- */}
      <Reindeer x={40} y={226} rudolph delay={0} />
      <Reindeer x={176} y={228} scale={0.92} graze delay={0.6} />

      {/* front mound covers hooves + door step */}
      <path
        d="M0 240 L0 224 C40 216 90 219 140 221 C190 223 235 218 285 212 C330 206 380 210 430 209 C480 208 540 211 580 215 C600 217 612 220 620 222 L620 240 Z"
        fill="url(#yardMound)"
      />
      <path
        d="M0 224 C40 216 90 219 140 221 C190 223 235 218 285 212 C330 206 380 210 430 209 C480 208 540 211 580 215 C600 217 612 220 620 222"
        fill="none"
        stroke="#cfe0ef"
        strokeWidth="1.4"
      />
    </svg>
  );
}
