// Vector layers stay independent of the search box and scale with the window.
export function FlowArtwork() {
  return (
    <div className="vista-art" aria-hidden="true">
      <i />
      <svg viewBox="0 0 1200 400" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id="sunset-crest" x1="0" y1="0" x2=".8" y2=".7">
            <stop stopColor="#8055d8" />
            <stop offset=".54" stopColor="#ff736b" />
            <stop offset=".8" stopColor="#ffab83" />
            <stop offset="1" stopColor="#a13170" />
          </linearGradient>
          <linearGradient id="sunset-swell" x1=".2" y1=".8" x2=".9" y2=".05">
            <stop stopColor="#150f39" />
            <stop offset=".57" stopColor="#932870" />
            <stop offset=".86" stopColor="#fc5872" />
            <stop offset="1" stopColor="#ffb080" />
          </linearGradient>
          <linearGradient id="sunset-tide" x1=".5" y1="1" x2=".8" y2="0">
            <stop stopColor="#1b102e" />
            <stop offset=".58" stopColor="#51206a" />
            <stop offset=".9" stopColor="#bc336c" />
            <stop offset="1" stopColor="#ff846b" />
          </linearGradient>
          <linearGradient id="sunset-edge">
            <stop stopColor="#ffe8b4" stopOpacity="0" />
            <stop offset=".68" stopColor="#ffe6b1" stopOpacity=".84" />
            <stop offset="1" stopColor="#ff96ab" stopOpacity=".1" />
          </linearGradient>
        </defs>
        <g className="crest">
          <path
            fill="url(#sunset-crest)"
            d="M-180 260 C100 25 260 400 570 208 S840 380 1130 170 S1360 10 1500 170 V540 H-180Z"
          />
          <path
            fill="none"
            stroke="url(#sunset-edge)"
            strokeWidth="2"
            d="M-180 260 C100 25 260 400 570 208 S840 380 1130 170 S1360 10 1500 170"
          />
        </g>
        <g className="swell">
          <path
            fill="url(#sunset-swell)"
            d="M-180 160 C200 40 480 420 730 215 C950 36 955 440 1220 202 S1430 360 1500 200 V540 H-180Z"
          />
          <path
            fill="none"
            stroke="url(#sunset-edge)"
            d="M-180 160 C200 40 480 420 730 215 C950 36 955 440 1220 202 S1430 360 1500 200"
          />
        </g>
        <g className="tide">
          <path
            fill="url(#sunset-tide)"
            d="M-180 240 C235 550 340 80 710 287 C965 437 1110 118 1340 176 L1450 540 H-180Z"
          />
          {Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              fill="none"
              stroke="url(#sunset-edge)"
              opacity={0.8 - i * 0.087}
              transform={'translate(0 ' + i * 6 + ')'}
              d="M-180 240 C235 550 340 80 710 287 C965 437 1110 118 1340 176"
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
