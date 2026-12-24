import targetSingleImg from '../../assets/corebook/icons/target-single.webp';
import targetAllFoesImg from '../../assets/corebook/icons/target-all-foes.webp';
import targetSelfImg from '../../assets/corebook/icons/target-self.webp';
import targetAllyImg from '../../assets/corebook/icons/target-ally.webp';
import targetAllAlliesImg from '../../assets/corebook/icons/target-all-allies.webp';
import targetAreaImg from '../../assets/corebook/icons/target-area.webp';
import targetFieldImg from '../../assets/corebook/icons/target-field.webp';
import effectRangedImg from '../../assets/corebook/icons/effect-ranged.webp';
import effectNeverMissImg from '../../assets/corebook/icons/effect-never-miss.webp';
import effectChanceImg from '../../assets/corebook/icons/effect-chance.webp';
import effectStatDownImg from '../../assets/corebook/icons/effect-stat-down.webp';
import effectStatUpImg from '../../assets/corebook/icons/effect-stat-up.webp';
import type {
  CorebookMoveEffectId,
  CorebookMoveTargetId,
  IconBaseProps,
} from './iconTypes';

const TARGET_IMG_MAP: Record<CorebookMoveTargetId, string> = {
  single: targetSingleImg,
  allFoes: targetAllFoesImg,
  self: targetSelfImg,
  ally: targetAllyImg,
  allAllies: targetAllAlliesImg,
  area: targetAreaImg,
  field: targetFieldImg,
};

const EFFECT_IMG_MAP: Record<CorebookMoveEffectId, string> = {
  ranged: effectRangedImg,
  neverMiss: effectNeverMissImg,
  chance: effectChanceImg,
  statDown: effectStatDownImg,
  statUp: effectStatUpImg,
};

export interface MoveTargetIconProps extends IconBaseProps {
  target: CorebookMoveTargetId;
}

export interface MoveEffectIconProps extends IconBaseProps {
  effect: CorebookMoveEffectId;
}

export function MoveTargetIcon({
  target,
  size = 24,
  className = '',
  title,
}: MoveTargetIconProps) {
  const numericSize = typeof size === 'number' ? size : Number.parseFloat(size) || 24;
  return (
    <img
      src={TARGET_IMG_MAP[target]}
      alt={title ?? ''}
      title={title}
      aria-hidden={title ? undefined : true}
      width={numericSize}
      height={numericSize}
      decoding="async"
      draggable={false}
      className={`inline-block shrink-0 rounded-md object-contain shadow-xs ${className}`}
      style={{ width: numericSize, height: numericSize }}
    />
  );
}

export function MoveEffectIcon({
  effect,
  size = 24,
  className = '',
  title,
}: MoveEffectIconProps) {
  const numericSize = typeof size === 'number' ? size : Number.parseFloat(size) || 24;
  return (
    <img
      src={EFFECT_IMG_MAP[effect]}
      alt={title ?? ''}
      title={title}
      aria-hidden={title ? undefined : true}
      width={numericSize}
      height={numericSize}
      decoding="async"
      draggable={false}
      className={`inline-block shrink-0 rounded-md object-contain shadow-xs ${className}`}
      style={{ width: numericSize, height: numericSize }}
    />
  );
}
