import { memo } from 'react';
import { useI18n } from '../../i18n';
import type { MapPresetId } from '../../types';

interface MapPresetSvgProps {
  presetId?: MapPresetId;
}

/**
 * Mappe vettoriali evocative stile Corebook 3.0.
 * - `summer-resort-town`: basata sulla bozza del Borgo Estivo (Piazza circolare,
 *   Bar/Club, villette estive, ponte verso est, Sacrario, Lab. Idrografico).
 * - `battlefield-village`: basata sulla bozza del Villaggio del Campo Lotta
 *   (Piazza triangolare, strade rosse, Campo di Lotta verde tratteggiato).
 * - `emerald-clearing`: radura tattica stile mockup Stitch.
 */
export const MapPresetSvg = memo(function MapPresetSvg({
  presetId = 'blank-grid',
}: MapPresetSvgProps) {
  const { t } = useI18n();

  if (presetId === 'summer-resort-town') {
    return (
      <svg
        viewBox="0 0 1000 740"
        className="h-full w-full select-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="hatch-red-borgo"
            width="10"
            height="10"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="10"
              stroke="#B82525"
              strokeWidth="2"
              strokeOpacity="0.4"
            />
          </pattern>
        </defs>

        {/* Sfondo terra */}
        <rect width="1000" height="740" fill="#EAE7DC" />

        {/* Fiume / scogliera centrale */}
        <path
          d="M 455 0 C 445 120, 415 210, 445 310 C 460 360, 425 440, 470 530 C 510 610, 560 660, 620 740 L 1000 740 L 1000 0 Z"
          fill="#DFE7DD"
        />
        <path
          d="M 455 0 C 445 120, 415 210, 445 310 C 460 360, 425 440, 470 530 C 510 610, 560 660, 620 740"
          fill="none"
          stroke="#4F7F6A"
          strokeWidth="3"
          strokeDasharray="10 6"
        />

        {/* Costa orientale / Sacrario */}
        <path
          d="M 700 0 C 690 70, 725 130, 790 155 C 865 180, 920 120, 1000 95"
          fill="none"
          stroke="#4F7F6A"
          strokeWidth="2.5"
          strokeDasharray="8 6"
        />

        {/* Strade rosse principali */}
        <g fill="none" stroke="#B82525" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.72">
          {/* Da nord alla piazza */}
          <path d="M 215 95 C 260 110, 275 140, 265 205 L 250 265" />
          {/* Dalla piazza verso est (ponte + complesso + laboratorio + sacrario) */}
          <path d="M 295 280 L 820 330 L 845 145 L 770 140" />
          <path d="M 620 310 L 620 265" />
          <path d="M 820 330 L 860 65" />
          {/* Dalla piazza al quartiere estivo sud-ovest */}
          <path d="M 215 335 C 165 390, 125 425, 130 475 C 138 545, 225 635, 315 620 C 375 610, 405 640, 415 725" />
          <path d="M 225 335 C 275 390, 320 490, 395 625" />
        </g>
        <g fill="none" stroke="#F5F3EC" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 215 95 C 260 110, 275 140, 265 205 L 250 265" />
          <path d="M 295 280 L 820 330 L 845 145 L 770 140" />
          <path d="M 620 310 L 620 265" />
          <path d="M 820 330 L 860 65" />
          <path d="M 215 335 C 165 390, 125 425, 130 475 C 138 545, 225 635, 315 620 C 375 610, 405 640, 415 725" />
          <path d="M 225 335 C 275 390, 320 490, 395 625" />
        </g>

        {/* Boschetti / alberi */}
        <g fill="#BDD0B2" stroke="#5A7A50" strokeWidth="2">
          <ellipse cx="305" cy="92" rx="95" ry="42" />
          <ellipse cx="185" cy="185" rx="34" ry="26" />
          <ellipse cx="335" cy="215" rx="28" ry="22" />
          <ellipse cx="102" cy="402" rx="28" ry="22" />
          <ellipse cx="75" cy="485" rx="22" ry="30" />
          <ellipse cx="265" cy="500" rx="58" ry="34" />
          <ellipse cx="360" cy="485" rx="22" ry="18" />
          <ellipse cx="355" cy="600" rx="24" ry="18" />
          <ellipse cx="775" cy="200" rx="24" ry="16" />
        </g>

        {/* Piazza circolare */}
        <circle cx="240" cy="285" r="56" fill="url(#hatch-red-borgo)" stroke="#B82525" strokeWidth="6" />
        <text
          x="240"
          y="291"
          textAnchor="middle"
          fill="#7D1E1E"
          fontSize="19"
          fontWeight="800"
          fontFamily="Exo 2, sans-serif"
        >
          {t('map.preset.landmark.plaza')}
        </text>

        {/* Bar / Club */}
        <g fill="#FFFFFF" stroke="#3C3C3B" strokeWidth="2.5">
          <rect x="98" y="232" width="66" height="82" rx="4" />
          <polygon points="98,250 76,273 98,296" />
        </g>
        <text x="128" y="216" textAnchor="middle" fill="#4A4A48" fontSize="14" fontWeight="700">
          {t('map.preset.landmark.barClub')}
        </text>

        {/* Case nord & villette estive sud-ovest */}
        <g fill="#F8F7F2" stroke="#3C3C3B" strokeWidth="2.2">
          <rect x="210" y="138" width="38" height="44" />
          <rect x="275" y="150" width="38" height="44" />
          <rect x="260" y="205" width="34" height="36" />
          <rect x="330" y="288" width="52" height="32" />
          <rect x="135" y="340" width="44" height="34" transform="rotate(-24 157 357)" />
          <rect x="85" y="425" width="42" height="32" transform="rotate(-24 106 441)" />
          <rect x="150" y="438" width="46" height="58" transform="rotate(-20 173 467)" />
          <rect x="65" y="510" width="48" height="52" transform="rotate(-18 89 536)" />
          <rect x="108" y="575" width="48" height="50" transform="rotate(-18 132 600)" />
          <rect x="165" y="625" width="48" height="52" transform="rotate(-12 189 651)" />
          <rect x="255" y="618" width="50" height="40" transform="rotate(-8 280 638)" />
          <rect x="420" y="565" width="42" height="48" />
          <rect x="348" y="395" width="44" height="52" transform="rotate(-22 370 421)" />
        </g>

        {/* Complesso orientale + Lab. Idrografico */}
        <rect x="545" y="220" width="310" height="190" fill="none" stroke="#3C3C3B" strokeWidth="2" strokeDasharray="8 5" />
        <g fill="#F8F7F2" stroke="#3C3C3B" strokeWidth="2.4">
          <rect x="560" y="232" width="48" height="48" />
          <rect x="625" y="228" width="76" height="44" />
          <rect x="720" y="242" width="54" height="42" />
          <rect x="560" y="294" width="52" height="40" />
          <rect x="635" y="292" width="70" height="44" />
          <rect x="730" y="298" width="52" height="42" />
          <rect x="572" y="352" width="70" height="42" />
          {/* Edificio principale Lab. Idrografico + cupola */}
          <rect x="705" y="354" width="132" height="72" rx="4" />
          <circle cx="772" cy="466" r="36" />
          <rect x="762" y="424" width="20" height="16" stroke="none" />
        </g>
        <text x="822" y="492" textAnchor="middle" fill="#3C3C3B" fontSize="14" fontWeight="700">
          {t('map.preset.landmark.hydroLab')}
        </text>

        {/* Sacrario */}
        <g fill="#F8F7F2" stroke="#3C3C3B" strokeWidth="2.4">
          <rect x="742" y="66" width="56" height="56" />
          <rect x="772" y="78" width="28" height="28" />
          <rect x="855" y="155" width="32" height="42" />
        </g>
        <text x="705" y="96" textAnchor="middle" fill="#3C3C3B" fontSize="14" fontWeight="700">
          {t('map.preset.landmark.shrine')}
        </text>

        {/* Rosa dei venti N */}
        <g transform="translate(155, 62)">
          <circle cx="0" cy="0" r="24" fill="#F8F7F2" stroke="#3C3C3B" strokeWidth="2.2" />
          <path d="M 0 -20 L 6 -2 L 0 -6 L -6 -2 Z" fill="#3C3C3B" />
          <text x="0" y="12" textAnchor="middle" fontSize="14" fontWeight="800" fill="#3C3C3B">
            N
          </text>
        </g>
      </svg>
    );
  }

  if (presetId === 'battlefield-village') {
    return (
      <svg
        viewBox="0 0 1000 740"
        className="h-full w-full select-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="hatch-red-vill"
            width="12"
            height="12"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="12"
              stroke="#B82525"
              strokeWidth="2.5"
              strokeOpacity="0.45"
            />
          </pattern>
          <pattern
            id="hatch-green-arena"
            width="14"
            height="14"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="14"
              stroke="#1E6B40"
              strokeWidth="3"
              strokeOpacity="0.42"
            />
          </pattern>
        </defs>

        <rect width="1000" height="740" fill="#EAE7DC" />

        {/* Boschetti perimetrali */}
        <g fill="#BDD0B2" stroke="#2F6A4A" strokeWidth="2.5">
          <ellipse cx="660" cy="145" rx="140" ry="52" />
          <ellipse cx="835" cy="340" rx="56" ry="96" />
          <ellipse cx="705" cy="545" rx="95" ry="58" />
          <ellipse cx="115" cy="485" rx="68" ry="44" />
          <ellipse cx="290" cy="560" rx="54" ry="70" />
        </g>

        {/* Strade rosse principali */}
        <g fill="none" stroke="#B82525" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.72">
          <path d="M 385 110 C 385 200, 395 275, 455 345 L 555 470 L 580 565" />
          <path d="M 155 565 C 215 510, 255 430, 300 365 C 340 310, 410 300, 455 345" />
          <path d="M 300 455 C 390 485, 480 480, 560 410 L 660 215 C 725 190, 775 210, 785 280 C 795 360, 795 430, 765 465 C 720 510, 620 490, 560 410" />
          <path d="M 785 250 L 905 205" />
        </g>
        <g fill="none" stroke="#F5F3EC" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 385 110 C 385 200, 395 275, 455 345 L 555 470 L 580 565" />
          <path d="M 155 565 C 215 510, 255 430, 300 365 C 340 310, 410 300, 455 345" />
          <path d="M 300 455 C 390 485, 480 480, 560 410 L 660 215 C 725 190, 775 210, 785 280 C 795 360, 795 430, 765 465 C 720 510, 620 490, 560 410" />
          <path d="M 785 250 L 905 205" />
        </g>

        {/* Piazza centrale triangolare */}
        <path
          d="M 290 445 C 325 350, 385 330, 435 330 L 518 422 C 460 475, 360 485, 290 445 Z"
          fill="url(#hatch-red-vill)"
          stroke="#B82525"
          strokeWidth="5"
        />
        <text
          x="408"
          y="420"
          textAnchor="middle"
          fill="#7D1E1E"
          fontSize="24"
          fontWeight="800"
          fontFamily="Exo 2, sans-serif"
        >
          {t('map.preset.landmark.plaza')}
        </text>

        {/* Campo di Lotta verde tratteggiato */}
        <rect
          x="612"
          y="255"
          width="148"
          height="182"
          rx="6"
          transform="rotate(-4 686 346)"
          fill="url(#hatch-green-arena)"
          stroke="#1E6B40"
          strokeWidth="3.5"
        />
        <text
          x="686"
          y="335"
          textAnchor="middle"
          fill="#144D2D"
          fontSize="20"
          fontWeight="800"
          fontFamily="Exo 2, sans-serif"
        >
          {t('map.preset.landmark.battlefieldLine1')}
        </text>
        <text
          x="686"
          y="358"
          textAnchor="middle"
          fill="#144D2D"
          fontSize="18"
          fontWeight="700"
          fontFamily="Exo 2, sans-serif"
        >
          {t('map.preset.landmark.battlefieldLine2')}
        </text>

        {/* Case del villaggio */}
        <g fill="#F8F7F2" stroke="#3C3C3B" strokeWidth="2.4">
          <rect x="330" y="155" width="38" height="50" />
          <rect x="330" y="218" width="38" height="50" />
          <rect x="415" y="175" width="44" height="52" />
          <rect x="498" y="195" width="46" height="60" transform="rotate(20 521 225)" />
          <rect x="425" y="255" width="52" height="50" transform="rotate(-12 451 280)" />
          <rect x="335" y="280" width="60" height="44" transform="rotate(-24 365 302)" />
          <rect x="255" y="318" width="56" height="44" transform="rotate(-28 283 340)" />
          <rect x="200" y="388" width="52" height="60" transform="rotate(22 226 418)" />
          <rect x="280" y="472" width="50" height="46" transform="rotate(20 305 495)" />
          <rect x="360" y="500" width="90" height="72" />
          <rect x="490" y="458" width="40" height="54" transform="rotate(-18 510 485)" />
          <rect x="520" y="518" width="40" height="54" />
          <rect x="590" y="468" width="42" height="50" />
          <rect x="780" y="445" width="48" height="44" transform="rotate(-22 804 467)" />
          <rect x="580" y="295" width="36" height="70" transform="rotate(-6 598 330)" />
        </g>
      </svg>
    );
  }

  if (presetId === 'emerald-clearing') {
    return (
      <svg
        viewBox="0 0 1200 800"
        className="h-full w-full select-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect width="1200" height="800" fill="#DCE5D6" />
        <ellipse cx="600" cy="400" rx="520" ry="330" fill="#E6ECE0" opacity="0.7" />
        <ellipse cx="260" cy="210" rx="220" ry="150" fill="#CEDBC5" opacity="0.45" />
        <ellipse cx="940" cy="600" rx="230" ry="160" fill="#CEDBC5" opacity="0.45" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 1200 800"
      className="h-full w-full select-none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <rect width="1200" height="800" fill="#EFECE4" />
    </svg>
  );
});
