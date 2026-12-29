import React from 'react';
import { CardColor } from '../types';
import { COLORS } from '../deckGenerator';

interface ColorChooserDialogProps {
  onSelect: (color: Exclude<CardColor, 'wild'>) => void;
  isOpen: boolean;
}

const BG = { red: 'bg-red-600', blue: 'bg-blue-600', green: 'bg-emerald-600', yellow: 'bg-amber-400 text-slate-950' };

export const ColorChooserDialog: React.FC<ColorChooserDialogProps> = ({ onSelect, isOpen }) => {
  if (!isOpen) return null;

  return (
    <div role="dialog" aria-label="Choose a color" className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-white/20 rounded-2xl w-full max-w-xs p-6 text-center">
        <h3 className="text-lg font-black text-white mb-4 uppercase">Choose a color</h3>
        <div className="grid grid-cols-2 gap-3">
          {COLORS.map((color) => (
            <button
              key={color}
              onClick={() => onSelect(color)}
              className={`h-24 rounded-xl border-4 border-white text-white font-black uppercase cursor-pointer hover:scale-105 transition-transform ${BG[color]}`}
            >
              {color}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
