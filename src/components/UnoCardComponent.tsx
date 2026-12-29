import React from 'react';
import { motion } from 'motion/react';
import { UnoCard, CardColor } from '../types';

interface UnoCardComponentProps {
  card: UnoCard;
  onClick?: () => void;
  disabled?: boolean;
  isPlayable?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'hand';
  faceDown?: boolean;
}

const colorMap: Record<CardColor, { bg: string; text: string }> = {
  red: { bg: 'bg-red-600', text: 'text-red-600' },
  blue: { bg: 'bg-blue-600', text: 'text-blue-600' },
  green: { bg: 'bg-emerald-600', text: 'text-emerald-600' },
  yellow: { bg: 'bg-amber-400', text: 'text-amber-500' },
  wild: { bg: 'bg-zinc-950', text: 'text-white' },
};

const sizeConfig = {
  xs: { box: 'w-8 sm:w-10 h-11 sm:h-13', corner: 'text-[7px]', center: 'text-xs', back: 'text-[9px]' },
  sm: { box: 'w-14 sm:w-20 h-20 sm:h-28', corner: 'text-[9px] sm:text-sm', center: 'text-2xl sm:text-4xl', back: 'text-lg sm:text-2xl' },
  md: { box: 'w-32 h-44', corner: 'text-lg', center: 'text-6xl', back: 'text-4xl' },
  lg: { box: 'w-40 h-56', corner: 'text-xl', center: 'text-7xl', back: 'text-5xl' },
  hand: { box: 'w-18 sm:w-22 h-26 sm:h-32', corner: 'text-xs sm:text-base', center: 'text-3xl sm:text-5xl', back: 'text-2xl' },
};

export const cardSymbol = (card: UnoCard) =>
  card.type === 'skip' ? '⊘' : card.type === 'reverse' ? '⇄' : card.type === 'wild' ? 'W' : String(card.value);

export const UnoCardComponent: React.FC<UnoCardComponentProps> = ({
  card,
  onClick,
  disabled = false,
  isPlayable = false,
  size = 'md',
  faceDown = false,
}) => {
  const s = sizeConfig[size];

  if (faceDown) {
    return (
      <div className={`${s.box} rounded-xl bg-zinc-950 border-[3px] border-slate-100 relative overflow-hidden flex items-center justify-center select-none shadow-md`}>
        <div className="absolute w-[120%] h-[55%] bg-red-600 rounded-[50%] rotate-[-25deg]" />
        <span className={`${s.back} relative font-black italic text-amber-300 -rotate-12 drop-shadow-[1px_2px_0_rgba(0,0,0,0.8)]`}>UNO</span>
      </div>
    );
  }

  const colors = colorMap[card.color];
  const symbol = cardSymbol(card);
  const name = card.type === 'number' ? String(card.value) : { skip: 'Skip', reverse: 'Reverse', draw2: '+2', wild: 'Wild', wild4: 'Wild +4' }[card.type];

  return (
    <motion.div
      id={card.id}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick && !disabled ? 0 : undefined}
      aria-label={card.color === 'wild' ? name : `${card.color} ${name}`}
      aria-disabled={onClick ? disabled : undefined}
      onClick={() => {
        if (!disabled && onClick) onClick();
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled && onClick) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`${s.box} rounded-2xl ${colors.bg} border-[3.5px] border-slate-100 relative select-none overflow-hidden flex-shrink-0 shadow-lg
        ${onClick && !disabled ? 'cursor-pointer' : 'cursor-default'}
        ${isPlayable ? 'outline-4 outline-solid outline-emerald-300' : ''}`}
    >
      <span className={`${s.corner} absolute top-1 left-1.5 font-black italic text-white`}>{symbol}</span>
      <span className={`${s.corner} absolute bottom-1 right-1.5 font-black italic text-white rotate-180`}>{symbol}</span>

      <div className="absolute w-[120%] h-[62%] top-[19%] left-[-10%] rounded-[50%] rotate-[-22deg] bg-white overflow-hidden">
        {card.color === 'wild' && (
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
            <div className="bg-red-600" />
            <div className="bg-blue-600" />
            <div className="bg-amber-400" />
            <div className="bg-emerald-600" />
          </div>
        )}
      </div>
      <span
        className={`${s.center} ${colors.text} absolute inset-0 flex items-center justify-center font-black italic`}
        style={card.color === 'wild' ? { textShadow: '2px 2px 0 #000, -1px -1px 0 #000' } : undefined}
      >
        {symbol}
      </span>
    </motion.div>
  );
};
