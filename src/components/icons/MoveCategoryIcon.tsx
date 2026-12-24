import type { MoveCategory } from '../../types';
import catPhysicalImg from '../../assets/corebook/icons/cat-physical.webp';
import catSpecialImg from '../../assets/corebook/icons/cat-special.webp';
import catSupportImg from '../../assets/corebook/icons/cat-support.webp';
import { normalizeMoveCategory, type IconBaseProps } from './iconTypes';

export interface MoveCategoryIconProps extends IconBaseProps {
  category: MoveCategory | string;
}

const CATEGORY_IMG_MAP: Record<MoveCategory, string> = {
  Physical: catPhysicalImg,
  Special: catSpecialImg,
  Support: catSupportImg,
};

/**
 * Categorie Mossa ufficiali estratte dal Corebook 3.0 (pag. 452):
 * - Physical (Fisica): esplosione gialla su rosso
 * - Special (Speciale): onde concentriche su blu
 * - Support (Supporto): yin-yang su grigio-sabbia
 */
export function MoveCategoryIcon({
  category,
  size = 16,
  className = '',
  title,
}: MoveCategoryIconProps) {
  const canonical = normalizeMoveCategory(category);
  const src = CATEGORY_IMG_MAP[canonical];
  const numericSize = typeof size === 'number' ? size : Number.parseFloat(size) || 16;
  const width = Math.round(numericSize * 1.55);
  const height = Math.round(numericSize);

  return (
    <img
      src={src}
      alt={title ?? ''}
      title={title}
      aria-hidden={title ? undefined : true}
      width={width}
      height={height}
      decoding="async"
      draggable={false}
      className={`inline-block shrink-0 rounded-[3px] object-contain ${className}`}
      style={{ width, height }}
    />
  );
}
